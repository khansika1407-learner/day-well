import { Archive, ArchiveRestore, CalendarClock, Check, Leaf, Pencil, Plus, Trash2 } from 'lucide-react'
import { icons, periodIcons } from '../data/habitOptions.js'
import { getLocalDate } from '../utils/dates.js'
import { getHabitPause, getHabitScheduleLabel } from '../utils/schedules.js'

export default function HabitCard({ habit, sample = false, manage = false, progress, trackingBlocked = false, onToggle, onRecord, onEdit, onArchive, onDelete, onPause, date = getLocalDate(), weekly }) {
  const Icon = icons.find((icon) => icon.value === habit.icon).component
  const PeriodIcon = periodIcons[habit.period]
  const isComplete = sample ? habit.completed : progress.completed
  const quantity = !sample && progress.quantity
  const pause = getHabitPause(habit, date)
  const nextPause = habit.pauses?.find((item) => item.startDate > date)
  const quantityStatus = quantity && (isComplete ? 'Full target met' : progress.busyDay
    ? `Busy-day target met · ${progress.busyDayTarget} ${progress.unit}`
    : progress.partial ? 'Partial progress' : 'Not started')

  return (
    <li className={`habit-card ${manage ? 'is-managed' : ''} ${!manage && isComplete ? 'is-complete' : ''} ${quantity && !manage && progress.busyDay ? 'has-busy-win' : ''}`}>
      <span className={`habit-icon tone-${habit.tone}`}><Icon size={23} strokeWidth={1.7} aria-hidden="true" /></span>
      <div className="habit-content">
        <div className="habit-heading">
          <h3>{habit.name}</h3>
          <span className="category">{habit.category}</span>
        </div>
        {habit.description && <p>{habit.description}</p>}
        <div className="habit-meta">
          <span><PeriodIcon size={13} aria-hidden="true" />{habit.period}</span>
          <span className="meta-dot" aria-hidden="true">·</span>
          <span>{sample ? habit.detail : quantity
            ? manage ? `Target: ${progress.target} ${progress.unit}` : `${progress.amount} / ${progress.target} ${progress.unit}`
            : getHabitScheduleLabel(habit, date)}</span>
          {quantity && <span>{getHabitScheduleLabel(habit, date)}</span>}
          {sample && habit.busyDay && <span className="busy-badge"><Leaf size={12} aria-hidden="true" />{habit.busyDay}</span>}
        </div>
        {weekly && <div className="weekly-target-note" role="status">
          <strong>{weekly.completed} / {weekly.target} completed days this week</strong>
          <span>{weekly.met ? 'Weekly goal met. Extra days are optional.' : `${weekly.remaining} more completed ${weekly.remaining === 1 ? 'day' : 'days'} to reach your goal.`}</span>
          {weekly.target < weekly.plannedTarget && <span>Short week: adjusted from {weekly.plannedTarget} to {weekly.target} available days.</span>}
        </div>}
        {!sample && (pause || nextPause) && <p className="pause-note">{pause
          ? `Paused through ${pause.endDate}` : `Next pause: ${nextPause.startDate} to ${nextPause.endDate}`}</p>}
        {quantity && !manage && <div className="quantity-details">
          <progress className="quantity-progress" aria-label={`${habit.name} progress`} value={progress.percentage} max="100" />
          <p className={`quantity-state ${progress.busyDay ? 'busy-state' : ''}`}>{quantityStatus}</p>
        </div>}
      </div>
      {!sample && (
        <div className="habit-actions">
          <button className="icon-button" disabled={trackingBlocked} onClick={() => onEdit(habit)} aria-label={`Edit habit: ${habit.name}`} title="Edit habit">
            <Pencil size={16} aria-hidden="true" />
          </button>
          {manage && (
            <>
              <button className="icon-button" disabled={trackingBlocked} onClick={() => onPause(habit)}
                aria-label={`Manage pauses for ${habit.name}`} title="Manage planned pauses">
                <CalendarClock size={16} aria-hidden="true" />
              </button>
              <button
                className="icon-button"
                disabled={trackingBlocked}
                onClick={() => onArchive(habit)}
                aria-label={`${habit.archived ? 'Restore' : 'Archive'} habit: ${habit.name}`}
                title={habit.archived ? 'Restore habit' : 'Archive habit'}
              >
                {habit.archived ? <ArchiveRestore size={16} aria-hidden="true" /> : <Archive size={16} aria-hidden="true" />}
              </button>
              <button className="icon-button danger-text" disabled={trackingBlocked} onClick={() => onDelete(habit)} aria-label={`Delete habit: ${habit.name}`} title="Delete habit">
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      )}
      {!manage && (quantity ? (
        <div className="habit-status quantity-status">
          <button className="secondary-button log-progress-button" disabled={trackingBlocked} onClick={() => onRecord(habit)} aria-label={`Record progress for ${habit.name}`}>
            <Plus size={14} aria-hidden="true" />{progress.amount > 0 ? 'Update' : 'Log'}
          </button>
          <span>{isComplete ? 'Done' : progress.busyDay ? 'Busy day' : progress.partial ? 'In progress' : 'To do'}</span>
        </div>
      ) : (
        <div className="habit-status">
          <button
            className={`check-button ${isComplete ? 'checked' : ''}`}
            disabled={sample || trackingBlocked}
            aria-pressed={sample ? undefined : isComplete}
            aria-label={sample
              ? `${habit.name}: ${isComplete ? 'complete' : 'not fully complete'} in sample data. Read-only preview.`
              : isComplete ? `Undo completion for ${habit.name}` : `Mark ${habit.name} complete`}
            title={sample ? 'Read-only sample check-in' : isComplete ? 'Undo today’s check-in' : 'Complete for today'}
            onClick={() => onToggle(habit, !isComplete)}
          >
            {isComplete && <Check size={19} strokeWidth={2.5} aria-hidden="true" />}
          </button>
          <span>{isComplete ? 'Done' : sample ? 'Sample' : 'To do'}</span>
        </div>
      ))}
    </li>
  )
}
