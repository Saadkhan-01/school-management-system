import { AdmissionApplication } from "../admissions/admission.model";
import { AcademicSession, SchoolClass, Section, Subject } from "../academics/academic.models";
import { Enrollment } from "../enrollments/enrollment.model";
import { ParentProfile } from "../parents/parent.model";
import { StaffProfile } from "../staff/staff.model";
import { Student } from "../students/student.model";
import { TeacherProfile } from "../teachers/teacher.model";
import { User } from "../users/user.model";
import { Attendance, normalizeDay } from "../attendance/attendance.model";
import { StaffAttendance } from "../hr/staffAttendance.model";
import { Invoice } from "../fees/fee.model";

/**
 * Dashboard statistics (§7 Admin overview, §8 Principal overview).
 * Every number is a live countDocuments() over a real collection — nothing is
 * hardcoded. Attendance (today, students + staff) and fees (invoice totals,
 * cancelled invoices excluded) are live aggregates over their real
 * collections; the *Note strings are built from those same figures.
 */
const money = (minor: number) => (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export async function dashboardStats(variant: "admin" | "principal") {
  const [
    totalStudents, activeStudents, totalTeachers, totalStaff, totalParents,
    totalClasses, totalSections, totalSubjects, totalUsers, activeEnrollments,
    pendingAdmissions, underReviewAdmissions, approvedAdmissions, currentSessionDoc,
    usersByRole,
  ] = await Promise.all([
    Student.countDocuments({}),
    Student.countDocuments({ status: "active" }),
    TeacherProfile.countDocuments({}),
    StaffProfile.countDocuments({}),
    ParentProfile.countDocuments({}),
    SchoolClass.countDocuments({}),
    Section.countDocuments({}),
    Subject.countDocuments({}),
    User.countDocuments({}),
    Enrollment.countDocuments({ status: "active" }),
    AdmissionApplication.countDocuments({ status: "Submitted" }),
    AdmissionApplication.countDocuments({ status: "Under Review" }),
    AdmissionApplication.countDocuments({ status: "Approved" }),
    AcademicSession.findOne({ isCurrent: true }).select("name startDate endDate").lean(),
    User.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
  ]);
  const roleCounts: Record<string, number> = {};
  for (const r of usersByRole) roleCounts[r._id] = r.count;

  // Attendance today: student dates are stored at UTC midnight; staff dates
  // at server-local midnight — a UTC day range covers both.
  const dayStart = normalizeDay(new Date());
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const today = { date: { $gte: dayStart, $lt: dayEnd } };
  const [studentMarked, studentPresent, staffMarked, staffPresent, feeAgg] = await Promise.all([
    Attendance.countDocuments(today),
    Attendance.countDocuments({ ...today, status: "present" }),
    StaffAttendance.countDocuments(today),
    StaffAttendance.countDocuments({ ...today, status: "present" }),
    Invoice.aggregate<{ invoices: number; totalInvoiced: number; collected: number }>([
      { $match: { status: { $ne: "cancelled" } } },
      { $group: { _id: null, invoices: { $sum: 1 }, totalInvoiced: { $sum: "$totalDue" }, collected: { $sum: "$amountPaid" } } },
    ]),
  ]);
  const fees = feeAgg[0] ?? { invoices: 0, totalInvoiced: 0, collected: 0 };
  const outstanding = Math.max(0, fees.totalInvoiced - fees.collected);
  const attendanceNote = studentMarked === 0 && staffMarked === 0
    ? "No attendance has been marked yet today."
    : `Today: ${studentPresent} of ${studentMarked} students present, ${staffPresent} of ${staffMarked} staff present.`;
  const feesNote = fees.invoices === 0
    ? "No invoices have been issued yet."
    : `${fees.invoices} invoice${fees.invoices === 1 ? "" : "s"} issued — ${money(fees.totalInvoiced)} invoiced, ${money(fees.collected)} collected, ${money(outstanding)} outstanding.`;
  return {
    variant,
    generatedAt: new Date().toISOString(),
    currentSession: currentSessionDoc ? { id: String(currentSessionDoc._id), name: currentSessionDoc.name, startDate: currentSessionDoc.startDate, endDate: currentSessionDoc.endDate } : null,
    totals: {
      students: totalStudents,
      activeStudents,
      teachers: totalTeachers,
      staff: totalStaff,
      parents: totalParents,
      classes: totalClasses,
      sections: totalSections,
      subjects: totalSubjects,
      users: totalUsers,
      activeEnrollments,
    },
    admissions: {
      pending: pendingAdmissions + underReviewAdmissions,
      submitted: pendingAdmissions,
      underReview: underReviewAdmissions,
      approvedAwaitingEnrollment: approvedAdmissions,
    },
    usersByRole: roleCounts,
    attendanceToday: {
      date: dayStart.toISOString().slice(0, 10),
      students: { marked: studentMarked, present: studentPresent },
      staff: { marked: staffMarked, present: staffPresent },
    },
    attendanceNote,
    fees: { invoices: fees.invoices, totalInvoiced: fees.totalInvoiced, collected: fees.collected, outstanding },
    feesNote,
  };
}
