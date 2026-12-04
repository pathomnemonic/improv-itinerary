// Expense CSV download (money completion): the browser side of the
// export whose text core/expenses.ts builds. Mirrors
// downloadCalendar in services/calendar-export.ts exactly: a Blob, an
// object URL, and a temporary anchor named from the trip title.

export function expenseFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (slug || 'trip') + '-expenses.csv';
}

export function downloadExpensesCsv(csv: string, title: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = expenseFileName(title);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
