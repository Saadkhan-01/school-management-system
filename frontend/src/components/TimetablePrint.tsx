import { Printer } from 'lucide-react';
import { refName, type Row } from '../services/academic';

/* Shared timetable print view (admin / student / parent).
 * Reuses the entries each page already fetched — no extra data fetching.
 * On screen only the Print button shows; in print the page chrome, form
 * controls and buttons are hidden (see @media print in index.css) and a
 * clean black-on-white table with a school/class title and date is shown. */

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** Canonical Mon→Sun order, then period number (backend sorts weekday A–Z). */
export function sortTimetableEntries(entries: Row[]): Row[] {
  return [...entries].sort((a, b) => {
    const day = WEEKDAYS.indexOf(String(a.weekday)) - WEEKDAYS.indexOf(String(b.weekday));
    return day !== 0 ? day : Number(a.periodNumber) - Number(b.periodNumber);
  });
}

export function PrintTimetableButton({ disabled = false }: { disabled?: boolean }) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed print:hidden"
      onClick={() => window.print()}
      disabled={disabled}
      title={disabled ? 'No timetable entries to print yet' : 'Print this timetable (A4 landscape)'}
    >
      <Printer size={15} /> Print
    </button>
  );
}

/** Print-only heading: school title, class/session line, and print date. */
export function TimetablePrintHeader({ subtitle }: { subtitle: string }) {
  const printedOn = new Date().toLocaleDateString(undefined, {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });
  return (
    <div className="hidden print:block mb-4">
      <h1 className="text-xl font-bold">School Timetable</h1>
      <p className="text-sm mt-1">{subtitle}</p>
      <p className="text-sm">Printed on {printedOn}</p>
    </div>
  );
}

/** Print-only clean table of the same entries the screen grid shows. */
export function PrintableTimetableTable({ entries, showClass = false }: { entries: Row[]; showClass?: boolean }) {
  if (entries.length === 0) return null;
  return (
    <table className="timetable-print-table hidden print:table w-full text-sm">
      <thead>
        <tr>
          <th>Day</th><th>Period</th><th>Time</th>
          {showClass && <th>Class</th>}
          <th>Subject</th><th>Teacher</th><th>Room</th>
        </tr>
      </thead>
      <tbody>
        {sortTimetableEntries(entries).map((e) => (
          <tr key={e._id}>
            <td className="capitalize">{String(e.weekday)}</td>
            <td>{String(e.periodNumber)}</td>
            <td>{String(e.startTime)}–{String(e.endTime)}</td>
            {showClass && <td>{refName(e.schoolClass)} · {refName(e.section)}</td>}
            <td>{refName(e.subject)}</td>
            <td>{refName(e.teacher)}</td>
            <td>{refName(e.classroom)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
