// Expense CSV download (money completion): the browser side of the
// export whose text core/expenses.ts builds. Mirrors
// downloadCalendar in services/calendar-export.ts exactly: both now
// delegate to the platform aware downloadFile helper.

import { downloadFile } from '../ui/download-file';

export function expenseFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (slug || 'trip') + '-expenses.csv';
}

export function downloadExpensesCsv(csv: string, title: string): boolean {
  return downloadFile(expenseFileName(title), csv, 'text/csv;charset=utf-8');
}
