import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  Flower2,
  Globe2,
  LayoutGrid,
  Leaf,
  ListChecks,
  Moon,
  Plus,
  RotateCcw,
  Sparkles,
  Settings2,
  Sun,
} from 'lucide-react'
import { sampleHabits } from './data/sampleHabits.js'
import { periods } from './data/habitOptions.js'
import Dialog from './components/Dialog.jsx'
import HabitForm from './components/HabitForm.jsx'
import HabitCard from './components/HabitCard.jsx'
import { useHabits } from './hooks/useHabits.js'
import { useAccountHabits } from './hooks/useAccountHabits.js'
import { useSession } from './hooks/useSession.js'
import { useToday } from './hooks/useToday.js'
import { getTrackingDate, getWeekStart } from './utils/dates.js'
import { getHabitProgress } from './utils/habitProgress.js'
import ProgressForm from './components/ProgressForm.jsx'
import CheckInForm from './components/CheckInForm.jsx'
import WeekView from './components/WeekView.jsx'
import { getHabitPause, getHabitSchedule, isHabitScheduled } from './utils/schedules.js'
import PauseManager from './components/PauseManager.jsx'
import { getWeeklyProgress } from './utils/weeklyProgress.js'
import AuthForm from './components/AuthForm.jsx'
import TimeZoneForm from './components/TimeZoneForm.jsx'
import InsightsView from './components/InsightsView.jsx'
import WeeklyResetView from './components/WeeklyResetView.jsx'
import HabitSuggestions from './components/HabitSuggestions.jsx'
import DataControls from './components/DataControls.jsx'
import { useTheme } from './hooks/useTheme.js'

const navigation = [
  { label: 'Today', icon: LayoutGrid, page: 'today' },
  { label: 'My habits', icon: ListChecks, page: 'habits' },
  { label: 'Week', icon: CalendarDays, page: 'week' },
  { label: 'Insights', icon: BarChart3, page: 'insights' },
  { label: 'Weekly reset', icon: RotateCcw, page: 'reset' },
]

function Navigation({ mobile = false, page }) {
  return (
    <nav
      className={mobile ? 'mobile-nav' : 'primary-nav'}
      aria-label={mobile ? 'Mobile navigation' : 'Main navigation'}
    >
      {navigation.map(({ label, icon: Icon, page: target }) =>
        target ? (
          <a className={`nav-item ${page === target ? 'active' : ''}`} href={`#${target}`} aria-current={page === target ? 'page' : undefined} key={label}>
            <Icon size={19} aria-hidden="true" />
            <span>{label}</span>
          </a>
        ) : (
          <button
            className="nav-item"
            disabled
            key={label}
            title={`${label} will be available in a later part`}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{label}</span>
            {!mobile && <span className="soon-label">Soon</span>}
          </button>
        ),
      )}
    </nav>
  )
}

function Sidebar({ page }) {
  return (
    <aside className="sidebar">
      <a href="#today" className="brand" aria-label="Daywell home">
        <span className="brand-mark"><Leaf size={22} aria-hidden="true" /></span>
        daywell<span className="brand-dot">.</span>
      </a>
      <p className="sidebar-label">YOUR SPACE</p>
      <Navigation page={page} />
      <div className="sidebar-bottom">
        <div className="sidebar-note">
          <Flower2 size={29} strokeWidth={1.4} aria-hidden="true" />
          <p>Progress, not<br />perfection.</p>
          <span>A little is better than nothing.</span>
        </div>
        <div className="prototype-label">
          <span className="status-dot" />
          Daywell · Built for real life
        </div>
      </div>
    </aside>
  )
}

function ProgressSummary({ total, completed, busyDay = 0, partial = 0, sample = false, hasHabits = false }) {
  const percentage = total ? Math.round((completed / total) * 100) : 0

  return (
    <section className="progress-card" aria-labelledby="progress-heading">
      <div>
        <div className="eyebrow"><span className="status-dot" /> A LITTLE ADDS UP</div>
        <h2 id="progress-heading">Your day, at a glance.</h2>
        <p>{!total ? hasHabits ? 'Nothing scheduled. A little room in your day.' : 'Start with one small habit.' : completed === total ? 'You made room for every habit today.' : 'There’s still room for a small win.'}</p>
        <div className="summary-stats">
          <div><strong>{completed}<span> / {total}</span></strong><span>habits completed</span></div>
          <span className="stat-divider" aria-hidden="true" />
          <div><strong>{total - completed}</strong><span>still to explore</span></div>
        </div>
        {!sample && <div className="summary-notes">
          <p>The ring counts full targets only.</p>
          {busyDay > 0 && <span>{busyDay} busy-day {busyDay === 1 ? 'target' : 'targets'} met</span>}
          {partial > 0 && <span>{partial} {partial === 1 ? 'habit' : 'habits'} with partial progress</span>}
        </div>}
      </div>
      <div className="progress-ring">
        <svg viewBox="0 0 120 120" role="img" aria-label={`${percentage}% of ${sample ? 'sample habits' : "today's habits"} fully completed`}>
          <circle className="ring-track" cx="60" cy="60" r="51" />
          <circle
            className="ring-value"
            cx="60"
            cy="60"
            r="51"
            pathLength="100"
            strokeDasharray={`${percentage} 100`}
            transform="rotate(-90 60 60)"
          />
        </svg>
        <div className="ring-label"><strong>{percentage}<span>%</span></strong><span>of today</span></div>
      </div>
    </section>
  )
}

function currentPage() {
  const page = window.location.hash.slice(1)
  return ['habits', 'week', 'insights', 'reset'].includes(page) ? page : 'today'
}

function BrowserTracker(props) {
  const data = useHabits()
  const day = useToday(data.timeZone ?? undefined)
  return <Tracker key={data.timeZone ?? 'device'} {...props} data={data} day={day} />
}

function AccountTracker({ user, onSessionEnded, ...props }) {
  const day = useToday(user.timeZone)
  const data = useAccountHabits(user, day.today, onSessionEnded)
  return <Tracker {...props} user={user} data={data} day={day} onSessionEnded={onSessionEnded} />
}

function Tracker({ data, day, user, onSignIn, onLogout, onTimeZoneChange, onSessionEnded, onDeleteAccount, theme, onToggleTheme, themeError, deletedNotice, signingOut = false }) {
  const { habits, checkIns, storageError, storageBlocked, createHabit, updateHabit, archiveHabit, deleteHabit: removeHabit, setHabitCompletion, setHabitAmount, planPause, endPause } = data
  const { today, refreshToday } = day
  const currentDate = () => getTrackingDate(user?.timeZone ?? data.timeZone ?? undefined)
  const [page, setPage] = useState(currentPage)
  const [period, setPeriod] = useState('All habits')
  const [showSamples, setShowSamples] = useState(false)
  const [archived, setArchived] = useState(false)
  const [editor, setEditor] = useState(null)
  const [suggestionEditor, setSuggestionEditor] = useState(false)
  const [dataEditor, setDataEditor] = useState(false)
  const [dataBusy, setDataBusy] = useState(false)
  const [progressEditor, setProgressEditor] = useState(null)
  const [pauseEditor, setPauseEditor] = useState(null)
  const [timeZoneEditor, setTimeZoneEditor] = useState(false)
  const [timeZoneBusy, setTimeZoneBusy] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [message, setMessage] = useState('')
  const todayHabits = habits.filter((habit) => !habit.archived && isHabitScheduled(habit, today.date)
    && getHabitSchedule(habit, today.date).weeklyTarget === null)
  const weeklyRows = getWeeklyProgress(habits, checkIns, getWeekStart(today.date), today.date).rows
    .filter((row) => row.weekly && !row.habit.archived && isHabitScheduled(row.habit, today.date))
  const flexibleRows = weeklyRows.filter((row) => period === 'All habits' || row.habit.period === period)
  const todayEntries = new Map(checkIns.filter((entry) => entry.date === today.date).map((entry) => [entry.habitId, entry]))
  const progressById = new Map(habits.map((habit) => [habit.id, getHabitProgress(habit, todayEntries.get(habit.id), today.date)]))
  const completedCount = todayHabits.filter((habit) => progressById.get(habit.id).completed).length
  const busyDayCount = todayHabits.filter((habit) => progressById.get(habit.id).busyDay).length
  const partialCount = todayHabits.filter((habit) => progressById.get(habit.id).partial).length
  const sampleMode = page === 'today' && showSamples
  const pausedToday = habits.filter((habit) => !habit.archived && getHabitPause(habit, today.date))
  const displayedHabits = page === 'habits'
    ? habits.filter((habit) => habit.archived === archived)
    : sampleMode ? sampleHabits : todayHabits
  const visibleHabits = displayedHabits.filter((habit) => page === 'habits' || period === 'All habits' || habit.period === period)

  useEffect(() => {
    function handleNavigation() {
      setPage(currentPage())
    }
    window.addEventListener('hashchange', handleNavigation)
    return () => window.removeEventListener('hashchange', handleNavigation)
  }, [])

  useEffect(() => {
    document.title = `${page === 'habits' ? 'My habits' : page === 'week' ? 'Week' : page === 'insights' ? 'Insights' : page === 'reset' ? 'Weekly reset' : 'Today'} · Daywell`
  }, [page])

  function openEditor(habit = null) {
    setMessage('')
    setEditor({ habit, date: currentDate(), error: '' })
  }

  async function handleSave(values) {
    if (editor.date !== currentDate()) {
      refreshToday()
      setEditor((current) => ({ ...current, error: 'A new day has started. Close this form and reopen it before editing.' }))
      return
    }
    if (await (editor.habit ? updateHabit(editor.habit, values) : createHabit(values))) {
      setMessage(editor.habit ? 'Habit updated.' : 'Habit created.')
      setEditor(null)
      setShowSamples(false)
      setPeriod('All habits')
      if (!editor.habit) setArchived(false)
    }
  }

  async function toggleArchive(habit) {
    if (await archiveHabit(habit)) {
      setMessage(habit.archived ? 'Habit restored.' : 'Habit archived. You can restore it from Archived.')
    }
  }

  async function deleteHabit() {
    if (await removeHabit(deleteTarget)) {
      setDeleteTarget(null)
      setMessage('Habit deleted.')
    }
  }

  async function handleCheckIn(habit, completed) {
    setMessage('')
    if (currentDate() !== today.date) {
      refreshToday()
      setMessage('A new day has started. Please check in again for today.')
      return
    }
    if (await setHabitCompletion(habit, completed, today.date)) {
      setMessage(completed ? 'Check-in saved.' : 'Check-in undone.')
    }
  }

  function openProgressEditor(habit) {
    setMessage('')
    if (currentDate() !== today.date) {
      refreshToday()
      setMessage('A new day has started. Please check in again for today.')
      return
    }
    setProgressEditor({ habit, date: today.date, progress: progressById.get(habit.id), error: '' })
  }

  async function handleProgressSave(amount) {
    if (!progressEditor.fromWeek && currentDate() !== progressEditor.date) {
      refreshToday()
      setProgressEditor((current) => ({ ...current, error: 'A new day has started. Close this form and reopen it to record today’s progress.' }))
      return
    }
    const save = progressEditor.progress.quantity ? setHabitAmount : setHabitCompletion
    if (await save(progressEditor.habit, amount, progressEditor.date, Boolean(progressEditor.fromWeek))) {
      setProgressEditor(null)
      setMessage(progressEditor.fromWeek ? `Check-in saved for ${progressEditor.date}.` : amount === 0 ? 'Today’s progress cleared.' : 'Progress saved.')
    }
  }

  function openWeekEditor(habit, date) {
    setMessage('')
    if (date > currentDate()) {
      refreshToday()
      setMessage('Future check-ins are not allowed.')
      return
    }
    const entry = checkIns.find((item) => item.habitId === habit.id && item.date === date)
    setProgressEditor({ habit, date, progress: getHabitProgress(habit, entry, date), fromWeek: true, error: '' })
  }

  function reloadAccount() {
    setEditor(null)
    setProgressEditor(null)
    setDeleteTarget(null)
    setPauseEditor(null)
    setMessage('')
    data.reload()
  }
  const reloadControl = data.needsReload && <button className="secondary-button" onClick={reloadAccount}>Refresh account</button>

  function openPauses(habit) {
    setMessage('')
    setPauseEditor({ habit, date: currentDate(), error: '' })
  }

  async function savePause(values, startDate) {
    if (pauseEditor.date !== currentDate()) {
      refreshToday()
      setPauseEditor((current) => ({ ...current, error: 'A new day has started. Close this form and reopen it before changing pauses.' }))
      return
    }
    const saved = values ? await planPause(pauseEditor.habit, values) : await endPause(pauseEditor.habit, startDate)
    if (saved) {
      setPauseEditor(null)
      setMessage(values ? 'Pause planned. Tracking will resume automatically after its end date.' : 'Pause updated. Today and past dates are unchanged.')
    }
  }

  async function saveTimeZone(value) {
    setTimeZoneBusy(true)
    try {
      const saved = await (user ? onTimeZoneChange(value) : data.changeTimeZone(value))
      if (saved) setTimeZoneEditor(false)
    } finally { setTimeZoneBusy(false) }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault()
        document.getElementById('main-content').focus()
      }}>Skip to content</a>
      <Sidebar page={page} />
      <div className="workspace">
        <header className="topbar">
          <a href="#today" className="mobile-brand"><Leaf size={21} aria-hidden="true" />daywell.</a>
          <div className="breadcrumb"><span>Your space</span><ChevronRight size={14} aria-hidden="true" /><strong>{page === 'habits' ? 'My habits' : page === 'week' ? 'Week' : page === 'insights' ? 'Insights' : page === 'reset' ? 'Weekly reset' : 'Today'}</strong></div>
          <div className="topbar-right">
            <span className="preview-badge">{user ? 'Account' : 'Browser-only'}</span>
            <button className="icon-button" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`} onClick={onToggleTheme}>
              {theme === 'light' ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
            </button>
            <button className="icon-button" aria-label="Data and account" title="Data and account"
              onClick={() => setDataEditor(true)} disabled={storageBlocked || signingOut}>
              <Settings2 size={18} aria-hidden="true" />
            </button>
            <button className="icon-button" aria-label="Time-zone settings" title="Time-zone settings"
              onClick={() => setTimeZoneEditor(true)} disabled={storageBlocked || signingOut}>
              <Globe2 size={18} aria-hidden="true" />
            </button>
            {user
              ? <button className="text-button" onClick={onLogout} disabled={data.saving || signingOut}>{signingOut ? 'Signing out...' : 'Log out'}</button>
              : <button className="text-button" onClick={onSignIn}>Sign in</button>}
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {themeError && <p className="tracking-note" role="status">{themeError}</p>}
          {deletedNotice && <p className="feedback-message" role="status">Your account was deleted. Browser-only habits are unchanged.</p>}
          <div className="page-heading">
            <div>
              <p className="date-label"><Sun size={15} aria-hidden="true" />{today.label}</p>
              <h1>{page === 'habits' ? <>Your habits. <span>Your pace.</span></> : page === 'week' ? <>Your week. <span>Your rhythm.</span></> : page === 'insights' ? <>Your progress. <span>Your story.</span></> : page === 'reset' ? <>A little reflection. <span>A fresh start.</span></> : <>Small steps. <span>Better days.</span></>}</h1>
              <p className="page-description">{page === 'habits' ? 'Make room for what matters. Adjust as you go.' : page === 'week' ? 'Review your routine, one week at a time.' : page === 'insights' ? 'See what is growing, without chasing perfection.' : page === 'reset' ? 'Keep what works. Make one realistic adjustment.' : 'Build a routine that makes room for real life.'}</p>
            </div>
            <div className="habit-heading-actions">
            <button className="secondary-button" onClick={() => setSuggestionEditor(true)} disabled={storageBlocked}>
              <Sparkles size={16} aria-hidden="true" />Suggest a habit
            </button>
            <button className="new-habit-button" onClick={() => openEditor()} disabled={storageBlocked}>
              <Plus size={18} aria-hidden="true" />New habit
            </button>
            </div>
          </div>
          <div className="preview-notice" role="note">
            <CircleHelp size={17} aria-hidden="true" />
            <p><strong>{sampleMode ? 'You are viewing a sample day.' : user ? `Account storage: ${user.email}` : 'Saved on this browser only.'}</strong> {sampleMode ? 'These are sample habits, not your personal records. Sample progress is for display only.' : user ? 'Saved to your account in the database. Browser-only habits are kept separate and are not uploaded.' : 'Clearing site data removes these habits and check-ins. Sign in for separate account storage. Avoid sensitive information.'}</p>
            {user && <button className="text-button" onClick={reloadAccount} disabled={data.loading || data.saving}>Refresh account</button>}
            {page === 'today' && (
              <button className="text-button" onClick={() => { setShowSamples(!showSamples); setPeriod('All habits') }}>
                {showSamples ? 'Back to my habits' : 'View sample day'}
              </button>
            )}
          </div>
          {storageError && !editor && !deleteTarget && !progressEditor && !pauseEditor && !timeZoneEditor && <p className="storage-error" role="alert">{storageError}</p>}
          {data.loading && <p className="account-loading" role="status">Loading your saved account habits...</p>}
          {data.saving && <p className="tracking-note" role="status">Saving to your account...</p>}
          {message && <p className="feedback-message" role="status">{message}</p>}
          {page === 'today' && !data.loading && <div className="overview-grid">
            <ProgressSummary
              total={sampleMode ? sampleHabits.length : todayHabits.length}
              completed={sampleMode ? sampleHabits.filter((habit) => habit.completed).length : completedCount}
              busyDay={busyDayCount}
              partial={partialCount}
              sample={sampleMode}
              hasHabits={habits.some((habit) => !habit.archived)}
            />
            <section className="gentle-card" aria-labelledby="gentle-heading">
              <div className="gentle-top"><span className="eyebrow">THE DAYWELL WAY</span><span className="sparkle-icon"><Sparkles size={18} aria-hidden="true" /></span></div>
              <h2 id="gentle-heading">Some days,<br />smaller is enough.</h2>
              <p>Five pages instead of twenty.<br />Keep a little room for busy days.</p>
              <div className="gentle-footer"><Leaf size={14} aria-hidden="true" />Your pace. Your progress.</div>
            </section>
          </div>}
          {page === 'today' && !sampleMode && <p className="tracking-note">Tracking in <strong>{today.timeZone.replaceAll('_', ' ')}</strong> ({user ? 'account' : 'browser'} time zone). A new day starts at local midnight; time-of-day labels do not restrict check-ins.</p>}
          {page === 'today' && !sampleMode && pausedToday.length > 0 && <p className="pause-notice" role="status">
            {pausedToday.length} {pausedToday.length === 1 ? 'habit is' : 'habits are'} on a planned pause today. No check-ins are due for them. <a href="#habits">Manage in My habits</a>.
          </p>}
          {page === 'reset' ? <WeeklyResetView key={today.date} data={data} today={today} user={user}
            onSessionEnded={onSessionEnded} onSave={async (values) => {
              const saved = await data.saveReset(values)
              if (saved) setMessage('Weekly reset saved. Only your confirmed adjustment was applied.')
              return saved
            }} />
            : page === 'insights' ? <InsightsView habits={habits} checkIns={checkIns} today={today} user={user}
            loading={data.loading || data.saving} loadError={data.needsReload || (!user && storageBlocked)}
            onSessionEnded={onSessionEnded} />
            : page === 'week' ? <WeekView habits={habits} checkIns={checkIns} today={today} blocked={storageBlocked} onEdit={openWeekEditor} onWeekChange={data.selectWeek} loading={data.loading || data.needsReload} loadError={data.needsReload} /> : <section className="habits-section" aria-labelledby="habits-heading">
            <div className="section-heading">
              <div><h2 id="habits-heading">{page === 'habits' ? (archived ? 'Archived habits' : 'Active habits') : sampleMode ? 'Sample day' : "Today's habits"} <span>{displayedHabits.length}</span></h2><p>{page === 'habits' ? 'Plan a dated pause, or archive to put a habit aside. Delete only when you are sure.' : 'A few small promises to yourself.'}</p></div>
              {page === 'habits' ? <div className="filter-group" role="group" aria-label="Habit status">
                {[false, true].map((value) => <button className={`filter-button ${archived === value ? 'selected' : ''}`} aria-pressed={archived === value} key={String(value)} onClick={() => { setArchived(value); setMessage('') }}>{value ? 'Archived' : 'Active'}</button>)}
              </div> : <div className="filter-group time-filters" role="group" aria-label="Filter habits by time of day">
                {['All habits', ...periods].map((filter) => (
                  <button
                    className={period === filter ? 'filter-button selected' : 'filter-button'}
                    aria-pressed={period === filter}
                    onClick={() => setPeriod(filter)}
                    key={filter}
                  >
                    {filter}
                  </button>
                ))}
              </div>}
            </div>
            <p className="sr-only" role="status">{visibleHabits.length + (page === 'today' && !sampleMode ? flexibleRows.length : 0)} {sampleMode ? 'sample ' : ''}habits shown</p>
            {visibleHabits.length ? <ul className="habit-list" aria-label={sampleMode ? 'Sample habits' : 'Your habits'}>
              {visibleHabits.map((habit) => <HabitCard habit={habit} date={today.date} sample={sampleMode} manage={page === 'habits'} progress={progressById.get(habit.id)} trackingBlocked={storageBlocked} onToggle={handleCheckIn} onRecord={openProgressEditor} onEdit={openEditor} onArchive={toggleArchive} onDelete={setDeleteTarget} onPause={openPauses} key={habit.id} />)}
            </ul> : !data.loading && !data.needsReload && (page === 'today' && !sampleMode && flexibleRows.length > 0
              ? <p className="tracking-note">No fixed-day habits in this view. Your flexible weekly goals are below.</p>
              : <div className="empty-state">
              <span className="habit-icon tone-amber"><Leaf size={23} aria-hidden="true" /></span>
              <h3>{page === 'habits' && archived ? 'No archived habits.' : displayedHabits.length || (page === 'today' && weeklyRows.length && period !== 'All habits') ? `No ${period.toLowerCase()} habits yet.` : page === 'today' && habits.some((habit) => !habit.archived) ? 'Nothing scheduled for today.' : 'A fresh start, just for you.'}</h3>
              <p>{page === 'habits' && archived ? 'Habits you archive will appear here. Restore them whenever you are ready.' : page === 'today' && !displayedHabits.length && habits.some((habit) => !habit.archived) ? 'Your other habits are waiting in My habits and Week. Enjoy some room in your day.' : 'Create a habit to make this space your own.'}</p>
              {!(page === 'habits' && archived) && <button className="secondary-button" onClick={() => openEditor()} disabled={storageBlocked}><Plus size={16} aria-hidden="true" />Create a habit</button>}
            </div>)}
          </section>}
          {page === 'today' && !sampleMode && flexibleRows.length > 0 && <section className="habits-section" aria-labelledby="flexible-heading">
            <div className="section-heading"><div>
              <h2 id="flexible-heading">Your flexible weekly habits</h2>
              <p>Choose your days. These weekly goals do not add daily requirements to the ring.</p>
            </div></div>
            <ul className="habit-list" aria-label="Your flexible weekly habits">
              {flexibleRows.map(({ habit, weekly }) => <HabitCard
                key={habit.id} habit={habit} weekly={weekly} date={today.date} progress={progressById.get(habit.id)}
                trackingBlocked={storageBlocked} onToggle={handleCheckIn} onRecord={openProgressEditor} onEdit={openEditor}
              />)}
            </ul>
          </section>}
          <footer className="page-footer"><span>Made for real life, not perfect streaks.</span><span>One day at a time <ArrowUpRight size={13} aria-hidden="true" /></span></footer>
        </main>
      </div>
      <Navigation mobile page={page} />
      {dataEditor && <Dialog title="Data and account" onClose={() => setDataEditor(false)} busy={dataBusy}>
        <DataControls user={user} data={data} timeZone={today.timeZone} onDelete={onDeleteAccount}
          onSessionEnded={onSessionEnded} onBusyChange={setDataBusy} />
      </Dialog>}
      {suggestionEditor && <Dialog title="Find a small habit" onClose={() => setSuggestionEditor(false)}>
        <HabitSuggestions user={user} blocked={storageBlocked} onSessionEnded={onSessionEnded} onChoose={(initialValues) => {
          setSuggestionEditor(false)
          setMessage('')
          setEditor({ habit: null, initialValues, date: currentDate(), error: '' })
        }} />
      </Dialog>}
      {timeZoneEditor && <Dialog title="Time-zone settings" onClose={() => setTimeZoneEditor(false)} busy={timeZoneBusy}>
        <TimeZoneForm value={user?.timeZone ?? data.timeZone ?? null} account={Boolean(user)}
          onSave={saveTimeZone} storageError={storageError} />
      </Dialog>}
      {pauseEditor && <Dialog title="Manage planned pauses" onClose={() => setPauseEditor(null)} busy={data.saving}>
        <PauseManager habit={pauseEditor.habit} today={pauseEditor.date} onPlan={(values) => savePause(values)}
          onEnd={(startDate) => savePause(null, startDate)} storageError={pauseEditor.error || storageError} />
        {reloadControl}
      </Dialog>}
      {editor && <Dialog title={editor.habit ? 'Edit habit' : 'Create a habit'} onClose={() => setEditor(null)} busy={data.saving}>
        <HabitForm habit={editor.habit} initialValues={editor.initialValues} today={today.date} hasHistory={Boolean(editor.habit && (editor.habit.hasHistory || checkIns.some((entry) => entry.habitId === editor.habit.id)))} onSave={handleSave} onCancel={() => setEditor(null)} storageError={editor.error || storageError} />
        {reloadControl}
      </Dialog>}
      {progressEditor && <Dialog title={progressEditor.progress.quantity ? 'Record progress' : 'Edit check-in'} onClose={() => setProgressEditor(null)} busy={data.saving}>
        <p className="time-of-day-note">Recording for {progressEditor.date}.</p>
        {progressEditor.progress.quantity
          ? <ProgressForm habit={progressEditor.habit} progress={progressEditor.progress} dated={Boolean(progressEditor.fromWeek)} onSave={handleProgressSave} onCancel={() => setProgressEditor(null)} error={progressEditor.error || storageError} />
          : <CheckInForm habit={progressEditor.habit} completed={progressEditor.progress.completed} onSave={handleProgressSave} onCancel={() => setProgressEditor(null)} error={progressEditor.error || storageError} />}
        {reloadControl}
      </Dialog>}
      {deleteTarget && <Dialog title="Delete this habit?" onClose={() => setDeleteTarget(null)} busy={data.saving}>
        <p className="delete-description">Delete <strong>{deleteTarget.name}</strong>? This permanently removes it and its check-in history from {user ? 'your account' : 'this browser'}. You cannot undo this. Archive it instead if you might want it back.</p>
        {storageError && <p className="form-error" role="alert">{storageError}</p>}
        <div className="dialog-actions">
          <button className="secondary-button" onClick={() => setDeleteTarget(null)} data-autofocus>Keep habit</button>
          <button className="danger-button" onClick={deleteHabit}>Delete permanently</button>
        </div>
        {reloadControl}
      </Dialog>}
    </div>
  )
}

function App() {
  const appearance = useTheme()
  const session = useSession()
  const [authMode, setAuthMode] = useState(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [deletedNotice, setDeletedNotice] = useState(false)

  async function authenticate(values, signup) {
    setDeletedNotice(false)
    setAuthBusy(true)
    try {
      if (await session.authenticate(values, signup)) setAuthMode(null)
    } finally { setAuthBusy(false) }
  }

  async function logout() {
    setSigningOut(true)
    try { await session.logout() } finally { setSigningOut(false) }
  }

  async function deleteAccount(values) {
    const deleted = await session.deleteAccount(values)
    if (deleted) setDeletedNotice(true)
    return deleted
  }

  const props = {
    onSignIn: () => setAuthMode('login'), onLogout: logout, onTimeZoneChange: session.changeTimeZone, signingOut,
    onDeleteAccount: deleteAccount, theme: appearance.theme, onToggleTheme: appearance.toggle,
    themeError: appearance.error, deletedNotice,
  }
  return <>
    {session.status === 'loading' || session.status === 'locked' ? <main className="session-gate" id="main-content" tabIndex={-1}>
      <span className="brand"><Leaf size={26} aria-hidden="true" />daywell.</span>
      <h1>{session.status === 'loading' ? 'Finding your space...' : 'Your account is safely hidden.'}</h1>
      {session.status === 'loading' ? <p role="status">Checking your session...</p> : <>
        <p role="alert">{session.error}</p>
        <div className="session-actions">
          <button className="primary-button" onClick={() => setAuthMode('login')}>Sign in</button>
          <button className="secondary-button" onClick={session.retry}>Retry connection</button>
          <button className="text-button" onClick={session.continueInBrowser}>Continue in Browser-only mode</button>
        </div>
        <p>Your browser-only habits are separate. No account data is saved in browser storage.</p>
      </>}
    </main> : session.user
      ? <AccountTracker key={`${session.user.id}:${session.user.timeZone}`} {...props} user={session.user} onSessionEnded={session.lock} />
      : <BrowserTracker {...props} />}
    {authMode && <Dialog title={authMode === 'signup' ? 'Create your account' : 'Sign in to Daywell'} onClose={() => setAuthMode(null)} busy={authBusy}>
      <AuthForm key={authMode} signup={authMode === 'signup'} onSubmit={authenticate} onSwitch={() => setAuthMode(authMode === 'signup' ? 'login' : 'signup')} />
      {authBusy && <p role="status" className="tracking-note">Connecting to your account...</p>}
    </Dialog>}
  </>
}

export default App
