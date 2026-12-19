import type {
  ClassData,
  SubjectData,
  TeacherType,
  TeachingAssignment,
  UserProfile,
} from "@/types";

export function formatClassLabel(namaKelas: string): string {
  const trimmed = (namaKelas ?? "").trim();
  if (!trimmed) return "-";
  return /^kelas\b/i.test(trimmed) ? trimmed : `Kelas ${trimmed}`;
}

export function sortClasses(classes: ClassData[]): ClassData[] {
  return [...classes].sort((a, b) => {
    const tingkatDiff = (a.tingkat ?? 0) - (b.tingkat ?? 0);
    if (tingkatDiff !== 0) return tingkatDiff;
    return a.namaKelas.localeCompare(b.namaKelas, "id", { numeric: true });
  });
}

export function sortSubjects(subjects: SubjectData[]): SubjectData[] {
  return [...subjects].sort((a, b) => {
    const urutanDiff = (a.urutan ?? 999) - (b.urutan ?? 999);
    if (urutanDiff !== 0) return urutanDiff;
    return a.namaMapel.localeCompare(b.namaMapel, "id");
  });
}

export function isAgamaSubject(subject: SubjectData): boolean {
  const text =
    `${subject.kodeMapel ?? ""} ${subject.namaMapel ?? ""}`.toLowerCase();
  return /\b(agama|pai|paibp|pabp|pak|pab|pah|pakh|pendidikan agama)\b/.test(
    text,
  );
}

export function isPjokSubject(subject: SubjectData): boolean {
  const text =
    `${subject.kodeMapel ?? ""} ${subject.namaMapel ?? ""}`.toLowerCase();
  return /\b(pjok|penjas|penjaskes|penjasorkes|olahraga|jasmani)\b/.test(text);
}

export function isAgamaOrPjokSubject(subject: SubjectData): boolean {
  return isAgamaSubject(subject) || isPjokSubject(subject);
}

export function isSubjectAvailableForClass(
  subject: SubjectData,
  cls: ClassData,
): boolean {
  if (!subject.tingkatList || subject.tingkatList.length === 0) return true;
  return subject.tingkatList.includes(cls.tingkat);
}

export function getDefaultClassTeacherSubjectIds(
  allSubjects: SubjectData[],
): string[] {
  return allSubjects.filter((s) => !isAgamaOrPjokSubject(s)).map((s) => s.id);
}

export function buildUniformAssignments(
  classIds: string[],
  subjectIds: string[],
  allClasses?: ClassData[],
  allSubjects?: SubjectData[],
): TeachingAssignment[] {
  const uniqueClasses = Array.from(new Set(classIds.filter(Boolean)));
  const uniqueSubjects = Array.from(new Set(subjectIds.filter(Boolean)));
  if (uniqueClasses.length === 0 || uniqueSubjects.length === 0) return [];

  const classMap = allClasses
    ? new Map(allClasses.map((c) => [c.id, c]))
    : null;
  const subjectMap = allSubjects
    ? new Map(allSubjects.map((s) => [s.id, s]))
    : null;

  return uniqueClasses
    .map((classId) => {
      const cls = classMap?.get(classId);
      const validSubjectIds =
        cls && subjectMap
          ? uniqueSubjects.filter((sid) => {
              const subj = subjectMap.get(sid);
              return subj ? isSubjectAvailableForClass(subj, cls) : false;
            })
          : [...uniqueSubjects];

      return {
        classId,
        subjectIds: validSubjectIds,
      };
    })
    .filter((item) => item.subjectIds.length > 0);
}

export function normalizeTeachingAssignments(
  teacher?: Partial<Pick<UserProfile, "teachingAssignments">> | null,
): TeachingAssignment[] {
  if (!teacher?.teachingAssignments?.length) return [];

  const map = new Map<string, Set<string>>();
  for (const item of teacher.teachingAssignments) {
    if (!item.classId) continue;
    if (!map.has(item.classId)) map.set(item.classId, new Set());
    const set = map.get(item.classId)!;
    for (const sid of item.subjectIds ?? []) {
      if (sid) set.add(sid);
    }
  }

  return Array.from(map.entries())
    .filter(([, subjectSet]) => subjectSet.size > 0)
    .map(([classId, subjectSet]) => ({
      classId,
      subjectIds: Array.from(subjectSet),
    }));
}

export function getAllowedClassesForTeacher(
  teacher: Partial<Pick<UserProfile, "teachingAssignments">> | null | undefined,
  allClasses: ClassData[],
): ClassData[] {
  const assignments = normalizeTeachingAssignments(teacher);
  if (assignments.length === 0) return [];

  const allowedSet = new Set(assignments.map((a) => a.classId));
  return sortClasses(allClasses.filter((cls) => allowedSet.has(cls.id)));
}

export function getAllowedSubjectsForTeacher(
  teacher: Partial<Pick<UserProfile, "teachingAssignments">> | null | undefined,
  classId: string,
  allSubjects: SubjectData[],
  allClasses?: ClassData[],
): SubjectData[] {
  if (!classId) return [];
  const assignments = normalizeTeachingAssignments(teacher);
  const found = assignments.find((a) => a.classId === classId);
  if (!found) return [];

  const subjectSet = new Set(found.subjectIds);
  const cls = allClasses?.find((c) => c.id === classId);

  return sortSubjects(
    allSubjects.filter(
      (subj) =>
        subjectSet.has(subj.id) &&
        (!cls || isSubjectAvailableForClass(subj, cls)),
    ),
  );
}

export function canTeacherAccessClassSubject(
  teacher: Partial<Pick<UserProfile, "teachingAssignments">> | null | undefined,
  classId: string,
  subjectId: string,
): boolean {
  if (!classId || !subjectId) return false;
  const assignments = normalizeTeachingAssignments(teacher);
  const found = assignments.find((a) => a.classId === classId);
  return Boolean(found?.subjectIds.includes(subjectId));
}

export function getWaliKelasClasses(
  teacherUid: string | null | undefined,
  allClasses: ClassData[],
): ClassData[] {
  if (!teacherUid) return [];
  return sortClasses(
    allClasses.filter((cls) => cls.waliKelasId === teacherUid),
  );
}

export function isWaliKelasOfClass(
  teacherUid: string | null | undefined,
  classId: string,
  allClasses: ClassData[],
): boolean {
  if (!teacherUid || !classId) return false;
  return allClasses.some(
    (cls) => cls.id === classId && cls.waliKelasId === teacherUid,
  );
}

export function getTeacherSummaryLabel(
  teacher:
    | Partial<Pick<UserProfile, "teacherType" | "teachingAssignments">>
    | null
    | undefined,
  allClasses: ClassData[],
  allSubjects: SubjectData[],
): { typeLabel: string; detailLabel: string; isConfigured: boolean } {
  const assignments = normalizeTeachingAssignments(teacher);
  if (assignments.length === 0) {
    return {
      typeLabel: "Belum Diatur",
      detailLabel: "Belum ada kelas & mapel ditugaskan",
      isConfigured: false,
    };
  }

  const typeMap: Record<TeacherType, string> = {
    guru_kelas: "Guru Kelas",
    guru_mapel: "Guru Mapel",
    keduanya: "Guru Kelas & Mapel",
  };
  const typeLabel = teacher?.teacherType
    ? typeMap[teacher.teacherType]
    : "Sudah Diatur";

  const classMap = new Map(
    allClasses.map((c) => [c.id, formatClassLabel(c.namaKelas)]),
  );
  const subjectMap = new Map(allSubjects.map((s) => [s.id, s.namaMapel]));

  const classNames = assignments.map(
    (a) => classMap.get(a.classId) ?? "Kelas?",
  );
  const allSubjIds = Array.from(
    new Set(assignments.flatMap((a) => a.subjectIds)),
  );

  const classSummary =
    classNames.length <= 3
      ? classNames.join(", ")
      : `${classNames.length} kelas`;
  const subjectSummary =
    allSubjIds.length <= 2
      ? allSubjIds.map((id) => subjectMap.get(id) ?? "Mapel?").join(", ")
      : `${allSubjIds.length} mapel`;

  return {
    typeLabel,
    detailLabel: `${classSummary} • ${subjectSummary}`,
    isConfigured: true,
  };
}
