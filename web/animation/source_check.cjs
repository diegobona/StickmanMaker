// Only parse the bounded virtual files received on stdin. No imports or execution
// from the work directory, no real filesystem resolution or project config.
const ts = require('typescript')
const path = require('node:path').posix
const { sources, files } = JSON.parse(require('node:fs').readFileSync(0, 'utf8'))
const root = '/work'
const inputs = new Map(Object.entries(sources).map(([k, v]) => [path.join(root, k), v]))
const options = {
  noLib: true, noEmit: true, types: [], target: ts.ScriptTarget.Latest,
  allowJs: true, checkJs: true, module: ts.ModuleKind.CommonJS,
  moduleResolution: ts.ModuleResolutionKind.Node10,
}
const host = {
  getCurrentDirectory: () => root, getDefaultLibFileName: () => '',
  getCanonicalFileName: s => s, useCaseSensitiveFileNames: () => true,
  getNewLine: () => '\n', writeFile() {},
  fileExists: s => inputs.has(s), readFile: s => inputs.get(s),
  getSourceFile(s, lang) {
    if (inputs.has(s)) return ts.createSourceFile(s, inputs.get(s), lang, true)
  },
}
const program = ts.createProgram([...inputs.keys()], options, host)
const checker = program.getTypeChecker()
const globals = new Set([...Object.getOwnPropertyNames(globalThis), 'require', 'module', 'exports',
  '__filename', '__dirname', 'arguments', 'fetch', 'URL', 'performance'])
const missing = new Set()
const hints = Object.create(null)
const contracts = Object.create(null)
// Follow actual exports (including renames), keeping parameter order, callback
// arguments and observed object keys together with the function that uses them.
function describeFunction(key, fn) {
  const file = fn.getSourceFile()
  const line = file.getLineAndCharacterOfPosition(fn.getStart()).line + 1
  const parameters = new Set()
  const uses = new Set(), callbacks = new Set(), returns = new Set()
  const keys = obj => (obj.properties || obj.elements || [])
    .map(p => p.propertyName || p.name).filter(n => n && ts.isIdentifier(n)).map(n => n.text).slice(0, 16)
  const label = n => ts.isIdentifier(n) ? n.text : ts.isObjectLiteralExpression(n) ? '{'+keys(n).join(',')+'}' : '…'
  const params = fn.parameters.map(p => {
    if (ts.isIdentifier(p.name)) parameters.add(p.name.text)
    if (ts.isObjectBindingPattern(p.name)) {
      for (const e of p.name.elements) if (ts.isIdentifier(e.name)) parameters.add(e.name.text)
      return '{'+keys(p.name).join(',')+'}'
    }
    return (p.dotDotDotToken ? '...' : '')+label(p.name)+(p.initializer || p.questionToken ? '?' : '')
  })
  function visit(n) {
    if (ts.isFunctionLike(n)) return
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression)
        && parameters.has(n.expression.text) && uses.size < 16
        && !(ts.isCallExpression(n.parent) && n.parent.expression === n))
      uses.add(n.expression.text+'.'+n.name.text)
    if (ts.isVariableDeclaration(n) && ts.isObjectBindingPattern(n.name) && n.initializer
        && ts.isIdentifier(n.initializer) && parameters.has(n.initializer.text)) {
      for (const k of keys(n.name)) if (uses.size < 16) uses.add(n.initializer.text+'.'+k)
      for (const e of n.name.elements) if (ts.isIdentifier(e.name)) parameters.add(e.name.text)
    }
    if (ts.isCallExpression(n) && callbacks.size < 8) {
      const callee = n.expression
      if (ts.isIdentifier(callee) && parameters.has(callee.text))
        callbacks.add(callee.text+'('+n.arguments.map(label).join(',')+')')
      else if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)
          && parameters.has(callee.expression.text) && n.questionDotToken)
        callbacks.add(callee.expression.text+'.'+callee.name.text+'('+n.arguments.map(label).join(',')+')')
    }
    if (ts.isReturnStatement(n) || n === fn.body) {
      let result = ts.isReturnStatement(n) ? n.expression : n
      while (result && ts.isParenthesizedExpression(result)) result = result.expression
      if (result && ts.isObjectLiteralExpression(result)) for (const k of keys(result)) returns.add(k)
    }
    ts.forEachChild(n, visit)
  }
  if (fn.body) visit(fn.body)
  const prefix = fn.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword) ? 'async ' : ''
  return (prefix+key+'('+params.join(',')+')@'+line+
    (callbacks.size ? ' 调用 '+[...callbacks].join(',') : '')+
    (returns.size ? ' ->{'+[...returns].join(',')+'}' : '')+
    (uses.size ? ' 读取 '+[...uses].join(',') : '')).slice(0, 340)
}

for (const file of program.getSourceFiles()) {
  const name = file.fileName.slice(root.length + 1)
  const fields = new Set()
  const api = new Map()
  function signature(key, type) {
    if (api.size >= 80 || api.has(key)) return
    const fn = type.getCallSignatures()[0]?.declaration
    if (fn?.body && fn.getSourceFile() === file) api.set(key, describeFunction(key, fn))
    else if (!fn && key !== 'module.exports' && (type.flags & ts.TypeFlags.Object)) {
      const keys = type.getProperties().filter(p=>p.valueDeclaration?.getSourceFile()===file)
        .map(p=>p.getName()).slice(0,20)
      if (keys.length) api.set(key,(key+' {'+keys.join(',')+'}').slice(0,240))
    }
  }
  const report = (offset, msg) => {
    const line = file.getLineAndCharacterOfPosition(offset).line + 1
    if (missing.size < 8) missing.add(name.slice(0, 80) + ':' + line + ' ' + msg.slice(0, 165))
  }
  const syntax = program.getSyntacticDiagnostics(file)
  for (const d of syntax.length ? syntax.slice(0, 1) : program.getSemanticDiagnostics(file)) {
    const msg = ts.flattenDiagnosticMessageText(d.messageText, ' ')
    const at = file.text.slice(d.start, d.start + d.length)
    if (!syntax.length) {
      if ([2304, 2552].includes(d.code)) {
        if (globals.has(at)) continue
      } else if ([2339, 2551].includes(d.code)) {
        // In this noLib program ordinary arrays often resolve to {}.
        // Only report missing members on a module or a known object shape.
        if (!/on type '(typeof |\{\s*[\w"'])/.test(msg)) continue
      } else if (![2305, 2554, 2555, 2724].includes(d.code)) continue
    }
    report(d.start, msg)
  }
  function inspect(n) {
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken
        && ts.isPropertyAccessExpression(n.left) && n.left.getText(file) === 'module.exports') {
      const type = checker.getTypeAtLocation(n.right)
      signature('module.exports', type)
      for (const item of type.getProperties().slice(0, 80))
        signature(item.getName(), checker.getTypeOfSymbolAtLocation(item, n.right))
    }
    if (ts.isCallExpression(n) && !n.arguments.some(ts.isSpreadElement)) {
      // JS allows omitted arguments. Flag only direct calls to local declarations
      // and present them as suggestions, never as execution blockers.
      const def = checker.getResolvedSignature(n)?.declaration
      if (def && inputs.has(def.getSourceFile().fileName) && def.parameters
          && def.parameters.slice(n.arguments.length).some(p => !p.initializer && !p.dotDotDotToken && !p.questionToken))
        report(n.getStart(), n.expression.getText(file).slice(0, 40) +
          ' 参数请核对，声明 ' + def.parameters.length + ' 个，传入 ' + n.arguments.length + ' 个')
    }
    if (fields.size < 30) {
      if ((ts.isBindingElement(n) || ts.isParameter(n)) && n.initializer && ts.isIdentifier(n.name)) {
        const val = n.initializer.getText(file)
        if (/^(?:-?\d+(?:\.\d+)?|null|true|false|["'][\w\- ]{0,24}["'])$/.test(val))
          fields.add(n.name.text.slice(0, 35) + '=' + val)
      }
      if (ts.isBinaryExpression(n) && ['==','==='].includes(n.operatorToken.getText(file))
          && ts.isStringLiteral(n.right) && /^[\w-]{1,24}$/.test(n.right.text)
          && (ts.isIdentifier(n.left) || ts.isPropertyAccessExpression(n.left)))
        fields.add(n.left.getText(file).slice(0, 35) + ':' + n.right.text)
      if (ts.isReturnStatement(n) && n.expression && ts.isObjectLiteralExpression(n.expression)) {
        const keys = n.expression.properties.map(p => p.name && ts.isIdentifier(p.name) && p.name.text).filter(Boolean)
        if (keys.length) fields.add('->{' + keys.slice(0, 16).join(',') + '}')
      }
    }
    if (ts.isCallExpression(n) || ts.isImportDeclaration(n)) {
      const arg = n.moduleSpecifier || n.arguments[0]
      if (arg && ts.isStringLiteral(arg)) {
        const ref = arg.text
        const op = n.moduleSpecifier ? 'import' : n.expression.getText(file).split('.').pop()
        if (['import', 'require'].includes(op) && /^\.{1,2}\//.test(ref)) {
          const rel = path.join(path.dirname(name), ref)
          if (!['','.js','.cjs','.mjs','.json','.ts','/index.js'].some(ext => files.includes(rel+ext)))
            report(arg.getStart(), '未找到本地模块 ' + ref)
        } else if (['loadImage','readFile','readFileSync','openSync'].includes(op)
                   && /\.(png|webp|jpeg|jpg|wav|mp3|ttf|json)$/i.test(ref)
                   && !ref.includes('://') && (!ref.startsWith('/') || ref.startsWith('/work/'))
                   && !files.includes(path.relative(root, path.resolve(root, ref))))
          report(arg.getStart(), '未找到素材 ' + ref)
      }
    }
    ts.forEachChild(n, inspect)
  }
  if (!syntax.length) {
    inspect(file)
    const mod = checker.getSymbolAtLocation(file) || file.symbol
    if (mod) for (const sym of checker.getExportsOfModule(mod))
      signature(sym.getName(), checker.getTypeOfSymbolAtLocation(sym, file))
    if (api.size) contracts[name] = [...api.values()]
  }
  if (fields.size) hints[name] = [...fields].join(' ').slice(0, 490)
}
process.stdout.write(JSON.stringify({ hints, issues: [...missing], contracts }))
