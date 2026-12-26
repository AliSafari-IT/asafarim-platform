/**
 * Safeguarding: who counts as a minor, and which tutors may see and teach them.
 *
 * The date of birth decides, not `EduStudentProfile.isMinor`: that flag is only
 * written for children a parent adds, so a 15-year-old with their own account
 * never had it. As in age.ts, a missing date of birth means the most
 * restricted case.
 *
 * A tutor is cleared (`clearedForMinorsAt`) by an administrator, see
 * tutor-verification.ts.
 */

import { prisma } from "@asafarim/db";
import { computeAgeOn } from "./age";

export const ADULT_AGE = 18;

export const NOT_CLEARED_MESSAGE =
  "This request is only open to tutors who are cleared to teach students under 18.";

export function isTreatedAsMinor(
  profile: { dateOfBirth: Date | null } | null | undefined,
  now = new Date(),
): boolean {
  if (!profile?.dateOfBirth) return true;
  return computeAgeOn(profile.dateOfBirth, now) < ADULT_AGE;
}

/** False only when the student is (or may be) a minor and the tutor isn't cleared. */
export async function tutorMayTeachStudent(
  tutorId: string,
  studentId: string,
): Promise<boolean> {
  const student = await prisma.eduStudentProfile.findUnique({
    where: { userId: studentId },
    select: { dateOfBirth: true },
  });
  if (!isTreatedAsMinor(student)) return true;

  const tutor = await prisma.eduTutorProfile.findUnique({
    where: { userId: tutorId },
    select: { clearedForMinorsAt: true },
  });
  return tutor?.clearedForMinorsAt != null;
}

/** Which of these students this tutor may see now. For lists of older records. */
export async function studentsVisibleToTutor(
  tutor: { clearedForMinorsAt: Date | null },
  studentIds: string[],
): Promise<Set<string>> {
  if (tutor.clearedForMinorsAt) return new Set(studentIds);
  const students = await prisma.eduStudentProfile.findMany({
    where: { userId: { in: studentIds } },
    select: { userId: true, dateOfBirth: true },
  });
  return new Set(
    students.filter((s) => !isTreatedAsMinor(s)).map((s) => s.userId),
  );
}
