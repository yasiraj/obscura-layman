import { createRoot } from 'react-dom/client'
import { Mission } from './mission'
import { App } from './App'
import './styles.css'
import './panels.css'

createRoot(document.getElementById('root')!).render(
  <Mission>
    <App />
  </Mission>,
)
