import {
  Map as MapIcon,
  Video,
  FlagTriangleRight,
  Network,
  TableProperties,
  ChartNoAxesGantt,
  FileText,
  ChevronDown,
  Search,
  Bell,
  Settings,
  Info,
  Keyboard,
  CircleHelp,
  Star,
  Check,
  History,
  Plus,
  MapPin,
  ShieldCheck,
  ArrowRight,
  FolderOpen,
  Archive,
  Gamepad2,
} from 'lucide-react'
import { useMission } from './mission'
import { Pop, Button } from './ui'
import { events, byId } from './data'
import { clock } from './geo'
import { Logo } from './branding/Logo'

export const views = [
  ['map', 'Map', MapIcon],
  ['imagery', 'Imagery', Video],
  ['range', 'Range', FlagTriangleRight],
  ['graph', 'Graph', Network],
  ['objects', 'Objects', TableProperties],
  ['timeline', 'Timeline', ChartNoAxesGantt],
  ['briefing', 'Briefing', FileText],
] as const
export function Flag() {
  return (
    <svg width="17" height="12" viewBox="0 0 18 12" aria-label="Asteria" className="flag">
      <path fill="#2d6eb3" d="M0 0h18v12H0z" />
      <path fill="#e8f1fa" d="M0 6h18v2H0z" />
      <path fill="#16a294" d="M0 8h18v4H0z" />
      <path fill="#132f54" d="M0 0l10 6-10 6Z" />
      <path fill="#fff" d="M4.1 3.6 4.7 5.2 6.4 5.3 5 6.5 5.4 8.1 4.1 7.2 2.6 8.1 3 6.5 1.7 5.3 3.5 5.2Z" />
    </svg>
  )
}
export function Nav({ bottom = false }: { bottom?: boolean }) {
  const m = useMission()
  return (
    <nav className={bottom ? 'mobile-nav' : 'top-nav'} aria-label="Workspaces">
      {views.map(([v, title, Icon]) => (
        <button
          key={v}
          aria-label={title}
          title={v === 'range' ? 'Training range · Simulated kill chain' : title}
          aria-current={v === m.view ? 'page' : undefined}
          onClick={() => m.openView(v)}
        >
          <Icon size={bottom ? 18 : 16} />
          <span>{title}</span>
        </button>
      ))}
    </nav>
  )
}
export function Header() {
  const m = useMission()
  return (
    <header className="topbar">
      <div className="brand-zone">
        <Pop label="Obscura Layman menu" trigger={<Logo />} className="brand" align="left">
          {() => (
            <>
              <div className="menu-caption">Obscura Layman</div>
              {views.map(([v, title, I]) => (
                <button key={v} onClick={() => m.navigate(v)}>
                  <I />
                  {title}
                  {m.view === v && <Check className="push" />}
                </button>
              ))}
              <hr />
              <button onClick={() => location.assign('./strike.html')}>
                <Gamepad2 />
                Strike, the game
              </button>
              <button onClick={() => m.setModal('about')}>
                <Info />
                About this exercise
              </button>
            </>
          )}
        </Pop>
        <span className="divider" />
        <Pop
          label="Operation views"
          align="left"
          className="operation"
          trigger={
            <>
              <span>Operation Breakwater</span>
              <ChevronDown size={14} />
            </>
          }
        >
          {() => (
            <>
              <div className="menu-caption">Fictional scenario</div>
              <button
                onClick={() => {
                  m.navigate('map', 'VES-001')
                  m.goHome()
                  m.reveal(byId.get('VES-001')!)
                }}
              >
                <MapIcon />
                Strait overview
              </button>
              <button onClick={() => m.locate('ZON-001', false, 1.85)}>
                <MapPin />
                North channel
              </button>
              <button onClick={() => m.locate('ZON-002', false, 1.9)}>
                <MapPin />
                Orin recovery
              </button>
              <button onClick={() => m.locate('PRT-002', false, 2.35)}>
                <MapPin />
                Port Selene
              </button>
              <hr />
              {m.saved.slice(0, 4).map((p) => (
                <button key={p.name} onClick={() => m.applyView(p)}>
                  <Star />
                  {p.name}
                </button>
              ))}
              <button onClick={() => m.setModal('snapshot')}>
                <Plus />
                Save current map view
              </button>
              <button onClick={() => m.setModal('views')}>
                <FolderOpen />
                Manage saved views
              </button>
              {m.view !== 'range' && (
                <>
                  <hr />
                  <button onClick={() => m.setModal('workspace')}>
                    <Archive /> Workspace backup
                  </button>
                </>
              )}
            </>
          )}
        </Pop>
      </div>
      {!m.mobile && <Nav />}
      <div className="top-actions">
        <button className="quicksearch" aria-label="Search Obscura Layman" onClick={() => m.setModal('search')}>
          <Search size={15} />
          <span>Search</span>
          <kbd>⌘ K</kbd>
        </button>
        <Pop
          label="Notifications"
          className="icon-btn bell"
          trigger={
            <>
              <Bell />
              {m.unread.length > 0 && <i />}
            </>
          }
        >
          {() => (
            <div className="activity-popup">
              <div className="menu-caption">
                Notifications{' '}
                <button data-keep className="text-btn" onClick={() => m.setRead(events.map((e) => e.id))}>
                  Mark all read
                </button>
              </div>
              {events
                .filter((e) => e.at <= m.now && ['warning', 'critical'].includes(e.severity))
                .slice(0, 6)
                .map((e) => (
                  <button key={e.id} className="alert-item" onClick={() => m.openEvent(e.id)}>
                    <i className={'status-dot ' + (m.read.includes(e.id) ? 'quiet' : e.severity)} />
                    <span>
                      <strong>{e.title}</strong>
                      <small>{clock(e.at)} UTC</small>
                    </span>
                    <ArrowRight size={14} className="push" />
                  </button>
                ))}
              <hr />
              <button onClick={() => m.navigate('timeline')}>
                <History />
                All activity
              </button>
            </div>
          )}
        </Pop>
        <Button
          label="Play Strike, the game"
          className="top-help top-game"
          onClick={() => location.assign('./strike.html')}
        >
          <Gamepad2 />
        </Button>
        <Button label="Help and keyboard shortcuts" className="top-help" onClick={() => m.setModal('help')}>
          <CircleHelp />
        </Button>
        <span className="divider" />
        <Pop
          label="Account and settings"
          className="avatar-btn"
          trigger={
            <>
              <span className="avatar">AK</span>
              <ChevronDown size={13} />
            </>
          }
        >
          {() => (
            <>
              <div className="identity">
                <strong>Alex Kade</strong>
                <span>
                  <Flag />
                  Republic of Asteria
                </span>
                <small>Maritime Operations Center</small>
              </div>
              <hr />
              <button onClick={() => m.setModal('settings')}>
                <Settings />
                Workspace settings
              </button>
              <button onClick={() => m.setModal('help')}>
                <Keyboard />
                Keyboard shortcuts
              </button>
              <button onClick={() => m.setModal('about')}>
                <ShieldCheck />
                Exercise information
              </button>
            </>
          )}
        </Pop>
      </div>
    </header>
  )
}
