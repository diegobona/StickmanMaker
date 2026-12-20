// Fabricated offline inputs only. No user text or network credentials.
export const lines = [
  '旁白：开馆前，馆长和学徒在陶器室里听见了水声。',
  '动作：学徒把空碗放在地上，馆长举起一盏灯，绕过木架。',
  '学徒：我查了整晚，屋顶没有漏雨，水到底从哪里来呢？',
  '动作：她顺着水声低下头，发现了桌脚旁边的一条小水沟。',
  '馆长：你看，地底下那条老水渠，还在给花园送水。',
  '动作：学徒掀开木板，馆长把灯递过去，两个人相视一笑。',
]
export const script = lines.join('\n')
export const model = {
  script,
  background: '清晨的陶器展室，长木柜下有一条盖着木板的水沟。',
  roles: [
    {
      name: '馆长',
      mentions: [
        [1, '馆长'],
        [2, '馆长'],
        [5, '馆长'],
        [6, '馆长'],
      ],
    },
    {
      name: '学徒',
      mentions: [
        [1, '学徒'],
        [2, '学徒'],
        [3, '学徒'],
        [6, '学徒'],
      ],
    },
  ],
  uncertain: [[4, '她']],
}
export const personal = {
  id: 'p1234567890abcdef',
  name: '青竹',
  en: 'Qingzhu',
  voice: 'af_bella',
  design: 'braided hair and blue sleeves',
  archived: false,
  origin: 'upload',
}
