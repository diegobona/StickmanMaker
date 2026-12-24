import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Animation } from '../../src/stickman/Animation.tsx'
import { LibraryProvider } from '../../src/stickman/RoleLibrary.tsx'
import '../../src/stickman/studio.css'
import '../../src/stickman/mint.css'

function TestWorks() {
  const [balance, setBalance] = useState<number>()
  return (
    <main className="sm">
      <LibraryProvider scope="preview:0">
        <Animation
          scope="preview:0"
          active={false}
          works={true}
          setRunning={() => {}}
          balance={balance}
          setBalance={setBalance}
        />
      </LibraryProvider>
    </main>
  )
}

createRoot(document.getElementById('works')!).render(<TestWorks />)
