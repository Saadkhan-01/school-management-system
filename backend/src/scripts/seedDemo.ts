/**
 * Demo / testing seed — fills EVERY module with clearly-marked demo data so
 * the ERP can be tested end to end (Saad's request 2026-12-27).
 *
 * - IDEMPOTENT: every record is find-or-create on a stable demo key
 *   (demo emails, DEMO- admission/employee/invoice numbers, demo titles),
 *   so running it twice creates no duplicates and overwrites nothing.
 * - Real records are never modified: an existing current session is reused,
 *   existing admin accounts are untouched.
 * - Demo logins all use the throwaway password below; they are printed at
 *   the end. Delete/deactivate them before real launch.
 *
 * Run: npm run seed:demo   (needs MONGODB_URI)
 */
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { env } from "../config/env";
import { User } from "../modules/users/user.model";
import { AcademicSession, SchoolClass, Section, Subject, Classroom, TeacherAssignment, GradingScale } from "../modules/academics/academic.models";
import { TeacherProfile } from "../modules/teachers/teacher.model";
import { StaffProfile } from "../modules/staff/staff.model";
import { Student } from "../modules/students/student.model";
import { ParentProfile, ParentStudent } from "../modules/parents/parent.model";
import { Enrollment } from "../modules/enrollments/enrollment.model";
import { Attendance, normalizeDay } from "../modules/attendance/attendance.model";
import { StaffAttendance } from "../modules/hr/staffAttendance.model";
import { TimetableEntry } from "../modules/timetable/timetable.model";
import { Exam, ExamSchedule } from "../modules/examinations/exam.model";
import { Mark } from "../modules/examinations/marks.model";
import { Assignment, Submission, StudyMaterial } from "../modules/assignments/assignment.model";
import { FeeStructure, Invoice, Scholarship } from "../modules/fees/fee.model";
import { Payment, Receipt } from "../modules/payments/payment.model";
import { BookCategory, Book, BookCopy, BookIssue } from "../modules/library/library.model";
import { Bus, TransportRoute, TransportAllocation, MaintenanceRecord } from "../modules/transport/transport.model";
import { InventoryCategory, Supplier, InventoryItem, InventoryTransaction } from "../modules/inventory/inventory.model";
import { Complaint, DisciplineRecord } from "../modules/complaints/complaint.model";
import { LeaveApplication } from "../modules/leave/leave.model";
import { AdmissionApplication } from "../modules/admissions/admission.model";
import { PublicContentItem } from "../modules/website/contentItem.model";
import { Enquiry } from "../modules/website/enquiry.model";
import { CalendarEvent } from "../modules/events/event.model";
import { Notification } from "../modules/notifications/notification.model";
import { Visitor } from "../modules/visitors/visitor.model";
import { Certificate } from "../modules/certificates/certificate.model";
import { Expense, OtherIncome } from "../modules/finance/finance.model";
import { SalaryStructure, PayrollRun } from "../modules/payroll/payroll.model";

export const DEMO_PASSWORD = "Demo@12345";
const DAY = 86_400_000;
const daysFromNow = (n: number) => new Date(Date.now() + n * DAY);

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyModel = mongoose.Model<any>;
const created: Record<string, number> = {};
async function foc(model: AnyModel, filter: Record<string, unknown>, doc: Record<string, unknown>): Promise<any> {
  const existing = await model.findOne(filter);
  if (existing) return existing;
  const made = await model.create({ ...filter, ...doc });
  created[model.modelName] = (created[model.modelName] ?? 0) + 1;
  return made;
}

export async function seedDemo(): Promise<{ accounts: string[]; created: Record<string, number> }> {
  for (const k of Object.keys(created)) delete created[k];
  const hash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const mkUser = (key: string, name: string, role: string) =>
    foc(User as AnyModel, { email: `demo.${key}@demo.school` }, { name: `${name} (Demo)`, passwordHash: hash, role, isActive: true, isVerified: true, phone: "0300-0000000" });

  const principal = await mkUser("principal", "Demo Principal", "principal");
  const teacherU = await mkUser("teacher", "Demo Teacher", "teacher");
  const teacher2U = await mkUser("teacher2", "Demo Teacher Two", "teacher");
  const accountant = await mkUser("accountant", "Demo Accountant", "accountant");
  const librarian = await mkUser("librarian", "Demo Librarian", "librarian");
  const receptionist = await mkUser("receptionist", "Demo Receptionist", "receptionist");
  const parentU = await mkUser("parent", "Demo Parent", "parent");
  const parent2U = await mkUser("parent2", "Demo Parent Two", "parent");
  const studentU = await mkUser("student", "Demo Student One", "student");

  // Session: reuse the real current one; only create (and mark current) if none.
  const existingSession = await AcademicSession.findOne({ isCurrent: true });
  const session: any = existingSession ?? await foc(AcademicSession as AnyModel, { name: "Demo Session 2026-27" },
    { startDate: new Date("2026-08-01"), endDate: new Date("2027-05-31"), isCurrent: true });

  const class5 = await foc(SchoolClass as AnyModel, { name: "Demo Class 5", session: session._id }, { level: 5, description: "Demo class for testing" });
  const class6 = await foc(SchoolClass as AnyModel, { name: "Demo Class 6", session: session._id }, { level: 6, description: "Demo class for testing" });
  const sec5A = await foc(Section as AnyModel, { schoolClass: class5._id, name: "A" }, { capacity: 30 });
  const sec5B = await foc(Section as AnyModel, { schoolClass: class5._id, name: "B" }, { capacity: 30 });
  const sec6A = await foc(Section as AnyModel, { schoolClass: class6._id, name: "A" }, { capacity: 30 });

  const subjects: Record<string, any> = {};
  for (const [code, name] of [["DEMO-MATH", "Demo Mathematics"], ["DEMO-ENG", "Demo English"], ["DEMO-SCI", "Demo Science"], ["DEMO-URDU", "Demo Urdu"]] as const) {
    subjects[code] = await foc(Subject as AnyModel, { code, session: session._id }, { name, description: "Demo subject" });
  }
  const room101 = await foc(Classroom as AnyModel, { name: "Demo Room 101" }, { capacity: 35, location: "Demo Block, Ground Floor", facilities: "Whiteboard, projector" });
  await foc(Classroom as AnyModel, { name: "Demo Room 102" }, { capacity: 35, location: "Demo Block, First Floor" });
  await foc(GradingScale as AnyModel, { name: "Demo Grading Scale" }, {
    session: session._id, isDefault: false,
    ranges: [
      { min: 90, max: 100, grade: "A+", points: 4, remark: "Excellent" },
      { min: 80, max: 89, grade: "A", points: 3.7, remark: "Very good" },
      { min: 70, max: 79, grade: "B", points: 3, remark: "Good" },
      { min: 60, max: 69, grade: "C", points: 2.3, remark: "Fair" },
      { min: 50, max: 59, grade: "D", points: 1.7, remark: "Pass" },
      { min: 0, max: 49, grade: "F", points: 0, remark: "Fail" },
    ],
  });

  const teacher = await foc(TeacherProfile as AnyModel, { employeeId: "DEMO-T001" },
    { user: teacherU._id, qualification: "MSc Mathematics (Demo)", specialization: "Mathematics", phone: "0300-1111111", joiningDate: new Date("2024-08-01"), isActive: true });
  const teacher2 = await foc(TeacherProfile as AnyModel, { employeeId: "DEMO-T002" },
    { user: teacher2U._id, qualification: "MA English (Demo)", specialization: "English", phone: "0300-2222222", joiningDate: new Date("2024-08-01"), isActive: true });
  const staffOf = (emp: string, user: any, dept: string, desig: string) =>
    foc(StaffProfile as AnyModel, { employeeId: emp }, { user: user._id, department: dept, designation: desig, joiningDate: new Date("2024-08-01"), employmentStatus: "active" });
  await staffOf("DEMO-S001", principal, "Administration", "Principal");
  const accountantStaff = await staffOf("DEMO-S002", accountant, "Finance", "Accountant");
  await staffOf("DEMO-S003", librarian, "Library", "Librarian");
  await staffOf("DEMO-S004", receptionist, "Front Desk", "Receptionist");
  void accountantStaff;

  for (const [t, cls, sec, sub] of [
    [teacher, class5, sec5A, subjects["DEMO-MATH"]], [teacher, class5, sec5A, subjects["DEMO-SCI"]],
    [teacher2, class5, sec5A, subjects["DEMO-ENG"]], [teacher2, class5, sec5A, subjects["DEMO-URDU"]],
    [teacher, class6, sec6A, subjects["DEMO-MATH"]],
  ] as const) {
    await foc(TeacherAssignment as AnyModel,
      { teacher: t._id, schoolClass: cls._id, section: sec._id, subject: sub._id, session: session._id }, {});
  }

  // Students + parents + enrollments
  const studentDefs = [
    ["DEMO-001", "Demo", "Student One", "male", class5, sec5A, studentU._id],
    ["DEMO-002", "Demo", "Student Two", "female", class5, sec5A, undefined],
    ["DEMO-003", "Demo", "Student Three", "male", class5, sec5A, undefined],
    ["DEMO-004", "Demo", "Student Four", "female", class5, sec5B, undefined],
    ["DEMO-005", "Demo", "Student Five", "male", class6, sec6A, undefined],
    ["DEMO-006", "Demo", "Student Six", "female", class6, sec6A, undefined],
  ] as const;
  const students: any[] = []; const enrollments: any[] = [];
  for (const [adm, first, last, gender, cls, sec, userId] of studentDefs) {
    const st = await foc(Student as AnyModel, { admissionNumber: adm }, {
      firstName: first, lastName: last, gender, dateOfBirth: new Date("2015-03-15"),
      guardianName: "Demo Guardian", guardianRelation: "Father", guardianPhone: "0300-3333333",
      guardianEmail: "demo.parent@demo.school", city: "Demo City", status: "active",
      notes: "Demo student for testing", ...(userId ? { user: userId } : {}),
    });
    students.push(st);
    enrollments.push(await foc(Enrollment as AnyModel,
      { student: st._id, session: session._id, status: "active" },
      { schoolClass: cls._id, section: sec._id, enrollmentDate: daysFromNow(-60), statusNote: "Demo enrollment" }));
  }
  const parentProfile = await foc(ParentProfile as AnyModel, { user: parentU._id },
    { phone: "0300-3333333", city: "Demo City", occupation: "Demo Occupation" });
  const parent2Profile = await foc(ParentProfile as AnyModel, { user: parent2U._id },
    { phone: "0300-4444444", city: "Demo City", occupation: "Demo Occupation" });
  for (const [pu, pp, st, rel] of [
    [parentU, parentProfile, students[0], "Father"], [parentU, parentProfile, students[1], "Father"],
    [parent2U, parent2Profile, students[2], "Mother"],
  ] as const) {
    await foc(ParentStudent as AnyModel, { parentUser: pu._id, student: st._id },
      { parentProfile: pp._id, relationship: rel, isPrimaryContact: true, verified: true, verifiedBy: principal._id, verifiedAt: new Date() });
  }

  // Timetable: Mon–Fri, 4 periods for Demo Class 5-A
  const weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday"] as const;
  const periodPlan = [
    [subjects["DEMO-MATH"], teacher, "08:00", "08:45"], [subjects["DEMO-ENG"], teacher2, "08:45", "09:30"],
    [subjects["DEMO-SCI"], teacher, "09:45", "10:30"], [subjects["DEMO-URDU"], teacher2, "10:30", "11:15"],
  ] as const;
  for (const wd of weekdays) {
    for (let p = 0; p < periodPlan.length; p++) {
      const [sub, t, start, end] = periodPlan[p];
      await foc(TimetableEntry as AnyModel,
        { session: session._id, schoolClass: class5._id, section: sec5A._id, weekday: wd, periodNumber: p + 1 },
        { subject: sub._id, teacher: t._id, classroom: room101._id, startTime: start, endTime: end });
    }
  }

  // Attendance: last 5 days (incl. today), varied statuses
  const statusCycle = ["present", "present", "present", "late", "present", "absent"] as const;
  for (let d = 0; d < 5; d++) {
    const date = normalizeDay(daysFromNow(-d));
    for (let i = 0; i < students.length; i++) {
      await foc(Attendance as AnyModel, { student: students[i]._id, date }, {
        enrollment: enrollments[i]._id,
        schoolClass: enrollments[i].schoolClass, section: enrollments[i].section, session: session._id,
        status: d === 0 && i === 2 ? "absent" : statusCycle[(i + d) % statusCycle.length],
        markedBy: teacherU._id, note: "Demo attendance",
      });
    }
    for (const u of [teacherU, teacher2U, principal, accountant]) {
      await foc(StaffAttendance as AnyModel, { user: u._id, date },
        { status: d === 1 && u === teacher2U ? "late" : "present", markedBy: principal._id, note: "Demo staff attendance" });
    }
  }

  // Exams + schedules + marks (published) and one upcoming exam
  const exam = await foc(Exam as AnyModel, { name: "Demo Mid-Term Exam", session: session._id }, {
    type: "mid-term", classes: [class5._id, class6._id], startDate: daysFromNow(-14), endDate: daysFromNow(-10),
    status: "completed", resultStatus: "published", allowPositions: true,
    approvedBy: principal._id, approvedAt: daysFromNow(-8), publishedBy: principal._id, publishedAt: daysFromNow(-7),
  });
  await foc(Exam as AnyModel, { name: "Demo Final Exam", session: session._id }, {
    type: "final", classes: [class5._id, class6._id], startDate: daysFromNow(30), endDate: daysFromNow(35),
    status: "scheduled", resultStatus: "draft",
  });
  const examSubjects = [subjects["DEMO-MATH"], subjects["DEMO-ENG"], subjects["DEMO-SCI"]];
  for (let s = 0; s < examSubjects.length; s++) {
    const sched = await foc(ExamSchedule as AnyModel,
      { exam: exam._id, schoolClass: class5._id, section: sec5A._id, subject: examSubjects[s]._id },
      { date: daysFromNow(-14 + s), startTime: "09:00", endTime: "11:00", maxMarks: 100 });
    for (let i = 0; i < 3; i++) {
      await foc(Mark as AnyModel, { examSchedule: sched._id, student: students[i]._id },
        { exam: exam._id, obtainedMarks: 65 + ((i * 11 + s * 7) % 33), enteredBy: teacherU._id });
    }
  }

  // Assignments + submission + study material
  const assignment = await foc(Assignment as AnyModel, { title: "Demo Maths Assignment 1", session: session._id }, {
    teacher: teacher._id, createdBy: teacherU._id, schoolClass: class5._id, section: sec5A._id,
    subject: subjects["DEMO-MATH"]._id, instructions: "Demo: solve questions 1–10 from chapter 3.",
    deadline: daysFromNow(3), maxMarks: 20,
  });
  await foc(Assignment as AnyModel, { title: "Demo English Essay", session: session._id }, {
    teacher: teacher2._id, createdBy: teacher2U._id, schoolClass: class5._id, section: sec5A._id,
    subject: subjects["DEMO-ENG"]._id, instructions: "Demo: write 200 words on 'My School'.",
    deadline: daysFromNow(6), maxMarks: 25,
  });
  await foc(Submission as AnyModel, { assignment: assignment._id, student: students[0]._id }, {
    enrollment: enrollments[0]._id, content: "Demo submission text.", submittedAt: daysFromNow(-1),
    status: "graded", marks: 17, feedback: "Good work (demo).", feedbackPublished: true,
    gradedBy: teacherU._id, gradedAt: new Date(),
  });
  await foc(StudyMaterial as AnyModel, { title: "Demo Chapter 3 Notes", session: session._id }, {
    description: "Demo study material", schoolClass: class5._id, section: sec5A._id,
    subject: subjects["DEMO-MATH"]._id, teacher: teacher._id, uploadedBy: teacherU._id, fileName: "demo-chapter-3.pdf",
  });

  // Fees: structure, scholarship, invoices (paid / partial / overdue / unpaid), payments + receipts
  const feeStructure = await foc(FeeStructure as AnyModel, { name: "Demo Monthly Fee — Class 5", session: session._id }, {
    schoolClass: class5._id,
    lineItems: [{ label: "Tuition (Demo)", amount: 500000 }, { label: "Activity (Demo)", amount: 50000 }],
    totalAmount: 550000, lateFeePolicy: { type: "flat", value: 20000, graceDays: 5 },
    partialPaymentsAllowed: true, isActive: true, periodLabel: "Demo Month", createdBy: accountant._id,
  });
  await foc(Scholarship as AnyModel, { student: students[1]._id, reason: "Demo merit scholarship" },
    { session: session._id, type: "percent", value: 10, isActive: true, approvedBy: principal._id });
  const invoiceDefs = [
    ["DEMO-INV-001", 0, 550000, 550000, daysFromNow(-5), "paid"],
    ["DEMO-INV-002", 1, 550000, 200000, daysFromNow(10), "partially-paid"],
    ["DEMO-INV-003", 2, 550000, 0, daysFromNow(-12), "overdue"],
    ["DEMO-INV-004", 3, 550000, 0, daysFromNow(15), "unpaid"],
  ] as const;
  const invoices: any[] = [];
  for (const [num, si, total, paid, due, status] of invoiceDefs) {
    invoices.push(await foc(Invoice as AnyModel, { invoiceNumber: num }, {
      kind: "fees", student: students[si]._id, enrollment: enrollments[si]._id, session: session._id,
      feeStructure: feeStructure._id, periodLabel: "Demo Month",
      lineItems: feeStructure.lineItems, subtotal: total, totalDue: total, amountPaid: paid,
      dueDate: due, status, partialPaymentsAllowed: true,
      lateFeePolicy: { type: "flat", value: 20000, graceDays: 5 }, issuedBy: accountant._id,
      history: [{ at: daysFromNow(-20), by: accountant._id, action: "issued", detail: "Demo invoice" }],
    }));
  }
  const payDefs = [
    ["DEMO-PAY-001", 0, 550000, "verified"], ["DEMO-PAY-002", 1, 200000, "verified"], ["DEMO-PAY-003", 3, 100000, "pending-verification"],
  ] as const;
  for (const [ref, ii, amount, status] of payDefs) {
    const payment = await foc(Payment as AnyModel, { reference: ref }, {
      invoice: invoices[ii]._id, student: invoices[ii].student, amount, method: "cash", status,
      submittedBy: accountant._id, note: "Demo payment",
      ...(status === "verified" ? { verifiedBy: accountant._id, verifiedAt: daysFromNow(-4) } : {}),
    });
    if (status === "verified") {
      await foc(Receipt as AnyModel, { receiptNumber: ref.replace("PAY", "RCP") }, {
        payment: payment._id, invoice: invoices[ii]._id, student: invoices[ii].student,
        amount, method: "cash", status: "active", issuedBy: accountant._id, issuedAt: daysFromNow(-4),
      });
    }
  }

  // Library: category, books, copies, returned-late-with-fine + open overdue issue
  const bookCat = await foc(BookCategory as AnyModel, { name: "Demo Story Books" }, { description: "Demo category" });
  const book1 = await foc(Book as AnyModel, { title: "Demo Adventure Tales", author: "Demo Author" },
    { isbn: "978-0000000001", category: bookCat._id, publisher: "Demo Publishers", publicationYear: 2024 });
  const book2 = await foc(Book as AnyModel, { title: "Demo Science Wonders", author: "Demo Author" },
    { isbn: "978-0000000002", category: bookCat._id, publisher: "Demo Publishers", publicationYear: 2023 });
  const copy1 = await foc(BookCopy as AnyModel, { copyCode: "DEMO-BK-001" }, { book: book1._id, status: "available" });
  const copy2 = await foc(BookCopy as AnyModel, { copyCode: "DEMO-BK-002" }, { book: book2._id, status: "issued" });
  await foc(BookCopy as AnyModel, { copyCode: "DEMO-BK-003" }, { book: book1._id, status: "available" });
  await foc(BookIssue as AnyModel, { copy: copy1._id, borrowerStudent: students[0]._id, issueDate: normalizeDay(daysFromNow(-24)) }, {
    book: book1._id, issuedBy: librarian._id, dueDate: normalizeDay(daysFromNow(-10)),
    returnDate: normalizeDay(daysFromNow(-4)), fineAmount: 3000, finePaidAmount: 0, fineWaivedAmount: 0, fineStatus: "unpaid",
  });
  await foc(BookIssue as AnyModel, { copy: copy2._id, borrowerStudent: students[1]._id, issueDate: normalizeDay(daysFromNow(-17)) }, {
    book: book2._id, issuedBy: librarian._id, dueDate: normalizeDay(daysFromNow(-3)),
    fineAmount: 0, finePaidAmount: 0, fineWaivedAmount: 0, fineStatus: "none",
  });

  // Transport
  const bus = await foc(Bus as AnyModel, { registrationNumber: "DEMO-BUS-01" }, {
    name: "Demo Bus 1", capacity: 40, driverName: "Demo Driver", driverPhone: "0300-5555555",
    insuranceExpiry: daysFromNow(180), registrationExpiry: daysFromNow(300), fitnessExpiry: daysFromNow(120), isActive: true,
  });
  const route = await foc(TransportRoute as AnyModel, { name: "Demo Route — Main Road" }, {
    stops: ["Demo Stop A", "Demo Stop B", "School Gate"], monthlyFee: 300000,
    stopFees: [{ stop: "Demo Stop A", amount: 250000 }],
  });
  for (const [si, stop] of [[0, "Demo Stop A"], [4, "Demo Stop B"]] as const) {
    await foc(TransportAllocation as AnyModel, { student: students[si]._id, session: session._id, status: "active" },
      { route: route._id, bus: bus._id, stop });
  }
  await foc(MaintenanceRecord as AnyModel, { bus: bus._id, type: "Demo oil change", date: normalizeDay(daysFromNow(-20)) },
    { cost: 850000, note: "Demo maintenance", recordedBy: receptionist._id });

  // Inventory (one item deliberately low stock)
  const invCat = await foc(InventoryCategory as AnyModel, { name: "Demo Stationery" }, { description: "Demo category" });
  const supplier = await foc(Supplier as AnyModel, { name: "Demo Supplier Co." },
    { contactName: "Demo Contact", phone: "0300-6666666", email: "demo.supplier@demo.school", address: "Demo Market" });
  const itemDefs = [
    ["Demo Whiteboard Markers", 48, 10, 60, -12], ["Demo A4 Paper Reams", 4, 10, 20, -16], ["Demo Notebooks", 120, 20, 150, -30],
  ] as const;
  for (const [name, onHand, threshold, bought, issuedQty] of itemDefs) {
    const item = await foc(InventoryItem as AnyModel, { name, category: invCat._id },
      { unit: "pcs", quantityOnHand: onHand, lowStockThreshold: threshold });
    await foc(InventoryTransaction as AnyModel, { item: item._id, reference: `DEMO-TX-${name}` }, {
      type: "purchase", quantity: bought, supplier: supplier._id, note: "Demo purchase",
      recordedBy: accountant._id, balanceAfter: bought,
    });
    await foc(InventoryTransaction as AnyModel, { item: item._id, reference: `DEMO-TX-OUT-${name}` }, {
      type: "issued", quantity: issuedQty, note: "Demo issue to classes",
      recordedBy: accountant._id, balanceAfter: onHand,
    });
  }

  // Discipline, complaint, leave, admissions, enquiry, visitor, certificate
  await foc(DisciplineRecord as AnyModel, { student: students[2]._id, category: "Demo — Late arrival" }, {
    incidentDate: daysFromNow(-3), description: "Demo record: arrived late three times this week.",
    actionTaken: "Verbal warning and parent informed (demo).", recordedBy: teacherU._id,
  });
  await foc(Complaint as AnyModel, { submittedBy: parentU._id, category: "Demo — Transport" }, {
    submittedByRole: "parent", student: students[0]._id,
    description: "Demo complaint: bus was late on Monday morning.", assignedTo: receptionist._id, status: "in-progress",
    responses: [{ author: receptionist._id, authorRole: "receptionist", message: "Demo response: we are checking with the driver.", at: new Date() }],
  });
  await foc(LeaveApplication as AnyModel, { applicantUser: teacherU._id, reason: "Demo casual leave request" }, {
    applicantRole: "teacher", leaveType: "casual", fromDate: daysFromNow(7), toDate: daysFromNow(8), status: "pending",
  });
  await foc(LeaveApplication as AnyModel, { applicantUser: parentU._id, student: students[0]._id, reason: "Demo sick leave for child" }, {
    applicantRole: "parent", leaveType: "sick", fromDate: daysFromNow(-2), toDate: daysFromNow(-1),
    status: "approved", decidedBy: principal._id, decidedAt: daysFromNow(-2), decisionNote: "Approved (demo).",
  });
  await foc(AdmissionApplication as AnyModel, { guardianEmail: "demo.applicant@demo.school", studentName: "Demo Applicant One" }, {
    dateOfBirth: new Date("2016-01-20"), gender: "female", guardianName: "Demo Guardian",
    guardianRelation: "Mother", guardianPhone: "0300-7777777", desiredClass: "Demo Class 5",
    address: "Demo Street, Demo City", city: "Demo City", status: "Submitted",
    statusHistory: [{ status: "Submitted", note: "Demo application", at: new Date() }],
  });
  await foc(AdmissionApplication as AnyModel, { guardianEmail: "demo.applicant2@demo.school", studentName: "Demo Applicant Two" }, {
    dateOfBirth: new Date("2015-06-10"), gender: "male", guardianName: "Demo Guardian Two",
    guardianRelation: "Father", guardianPhone: "0300-8888888", desiredClass: "Demo Class 6",
    address: "Demo Street, Demo City", city: "Demo City", status: "Under Review",
    statusHistory: [{ status: "Submitted", at: daysFromNow(-2) }, { status: "Under Review", by: receptionist._id, byRole: "receptionist", at: daysFromNow(-1) }],
    reviewedBy: receptionist._id,
  });
  await foc(Enquiry as AnyModel, { email: "demo.enquiry@demo.school", subject: "Demo admission enquiry" },
    { name: "Demo Enquirer", message: "Demo: please share admission details for Class 5.", status: "new" });
  await foc(Visitor as AnyModel, { name: "Demo Visitor", purpose: "Demo parent meeting" }, {
    phone: "0300-9999999", visitingWhom: "Demo Principal", checkInAt: daysFromNow(-1),
    checkOutAt: new Date(daysFromNow(-1).getTime() + 3600_000), recordedBy: receptionist._id, note: "Demo visitor log",
  });
  await foc(Certificate as AnyModel, { referenceNumber: "CERT-2026-900001" }, {
    student: students[0]._id, type: "bonafide", issueDate: daysFromNow(-5),
    issuedBy: principal._id, status: "issued", notes: "Demo certificate",
  });

  // Calendar events, website content, notifications
  await foc(CalendarEvent as AnyModel, { title: "Demo Parent-Teacher Meeting" }, {
    type: "parent-meeting", startAt: daysFromNow(10), endAt: new Date(daysFromNow(10).getTime() + 3 * 3600_000),
    audience: ["parent", "teacher"], createdBy: principal._id,
  });
  await foc(CalendarEvent as AnyModel, { title: "Demo Sports Day" }, {
    type: "event", startAt: daysFromNow(20), endAt: new Date(daysFromNow(20).getTime() + 5 * 3600_000),
    audience: ["all"], createdBy: principal._id,
  });
  const contentDefs = [
    ["news", "Demo News: Science Fair Winners", "public"], ["event", "Demo Event: Annual Sports Day", "public"],
    ["gallery", "Demo Gallery: Classroom Activities", "public"], ["announcement", "Demo Announcement: Fee Deadline", "parents"],
  ] as const;
  for (const [type, title, audience] of contentDefs) {
    await foc(PublicContentItem as AnyModel, { type, title }, {
      description: `Demo ${type} item for testing.`, body: "Demo content body.", audience,
      status: "published", publishAt: daysFromNow(-1), isFeatured: type === "news", createdBy: principal._id,
    });
  }
  for (const [recipient, type, title, body] of [
    [parentU, "fee-invoice-generated", "Demo fee invoice", "Demo invoice DEMO-INV-001 has been generated."],
    [studentU, "assignment-created", "Demo assignment", "Demo Maths Assignment 1 is due in 3 days."],
    [teacherU, "system", "Demo welcome", "Demo data has been seeded for testing."],
  ] as const) {
    await foc(Notification as AnyModel, { recipient: recipient._id, title }, { type, body, isRead: false });
  }

  // Finance + payroll
  await foc(Expense as AnyModel, { payee: "Demo Electricity Bill", category: "utilities" },
    { amount: 4500000, date: daysFromNow(-6), method: "bank-transfer", note: "Demo expense", recordedBy: accountant._id });
  await foc(Expense as AnyModel, { payee: "Demo Stationery Shop", category: "supplies" },
    { amount: 1200000, date: daysFromNow(-4), method: "cash", note: "Demo expense", recordedBy: accountant._id });
  await foc(OtherIncome as AnyModel, { source: "Demo Donation", category: "donation" },
    { amount: 10000000, date: daysFromNow(-9), method: "bank-transfer", note: "Demo income", recordedBy: accountant._id });
  const salary = await foc(SalaryStructure as AnyModel, { employeeUser: teacherU._id }, {
    teacherProfile: teacher._id, employeeName: teacherU.name, baseSalary: 8000000,
    allowances: [{ label: "Demo allowance", amount: 500000 }], deductions: [{ label: "Demo deduction", amount: 200000 }],
    allowancesTotal: 500000, deductionsTotal: 200000, netSalary: 8300000, isActive: true,
  });
  const now = new Date();
  await foc(PayrollRun as AnyModel, { employeeUser: teacherU._id, month: now.getMonth() + 1, year: now.getFullYear() }, {
    salaryStructure: salary._id, employeeName: teacherU.name, baseSalary: 8000000,
    allowancesTotal: 500000, deductionsTotal: 200000, gross: 8500000, net: 8300000,
    status: "draft", generatedBy: accountant._id,
  });

  const accounts = [principal, teacherU, teacher2U, accountant, librarian, receptionist, parentU, parent2U, studentU]
    .map((u) => `${u.email} (${u.role})`);
  return { accounts, created: { ...created } };
}

async function main(): Promise<void> {
  if (!env.mongoUri) {
    console.error("[seed:demo] Refusing to run — MONGODB_URI is not set. No data was created.");
    process.exit(1);
  }
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 15000 });
  try {
    const { accounts, created: made } = await seedDemo();
    const total = Object.values(made).reduce((s, n) => s + n, 0);
    console.log(`[seed:demo] Done. Created ${total} new demo record(s)${total ? `: ${Object.entries(made).map(([k, v]) => `${k}=${v}`).join(", ")}` : " (everything already existed — idempotent re-run)"}.`);
    console.log(`[seed:demo] Demo logins (password for all: ${DEMO_PASSWORD}):`);
    for (const a of accounts) console.log(`  - ${a}`);
    console.log("[seed:demo] These are throwaway testing accounts — deactivate them before real launch.");
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("[seed:demo] Failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
