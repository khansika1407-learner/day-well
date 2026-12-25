export function getReportTotals(summary) {
  const goals = summary.weeklyGoals.filter((goal) => goal.target > 0)
  return {
    reviewDays: 7,
    todayInProgress: true,
    fixedDay: {
      expected: summary.expected, full: summary.completed, busyDay: summary.busyDay,
      partial: summary.partial, closedUnrecorded: summary.closedUnrecorded,
    },
    flexibleRecordedDates: {
      full: summary.weeklyCompleted, busyDay: summary.weeklyBusyDay, partial: summary.weeklyPartial,
    },
    currentCalendarWeek: {
      goals: goals.length, goalsMet: goals.filter((goal) => goal.met).length,
      goalsStillOpen: goals.filter((goal) => !goal.met).length,
    },
  }
}
