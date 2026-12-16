import { normalizeRollNo, serializeTimestamp } from "@/lib/registrations/validation";

type UnknownRecord = Record<string, unknown>;

export interface BattlegroundMember {
  name: string;
  rollNo: string;
  roll: string;
  branch?: string;
  year?: string;
  section?: string;
}

export interface BattlegroundRegistration {
  id: string;
  teamName: string;
  teamSize: number;
  leadName: string;
  leadRollNo: string;
  leadPhone: string;
  leadBranch?: string;
  leadYear?: string;
  leadSection?: string;
  bgId: string;
  status: string;
  paymentStatus?: string;
  fee?: number;
  transactionId?: string;
  paymentScreenshot?: string;
  upiId?: string;
  ticketId?: string;
  timestamp: string | null;
  members: BattlegroundMember[];
  morningPresent: string[];
  afternoonPresent: string[];
  morningAttendance: boolean;
  afternoonAttendance: boolean;
  attendance: boolean;
  certificateIssued?: boolean;
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown, fallback = "") {
  return typeof value === "string" ? value.trim() : fallback;
}

function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function rollNumbers(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map(normalizeRollNo).filter(Boolean)));
}

function getRollNumber(value: UnknownRecord) {
  return normalizeRollNo(value.rollNo ?? value.roll ?? value.registrationNumber);
}

function getMembers(raw: UnknownRecord): BattlegroundMember[] {
  const members = Array.isArray(raw.members) ? raw.members : [];

  return members.filter(isRecord).map((member) => {
    const rollNo = getRollNumber(member);
    return {
      name: stringValue(member.name, "Unknown Member"),
      rollNo,
      roll: rollNo,
      ...(stringValue(member.branch) && { branch: stringValue(member.branch) }),
      ...(stringValue(member.year) && { year: stringValue(member.year) }),
      ...(stringValue(member.section) && { section: stringValue(member.section) }),
    };
  });
}

export function normalizeBattlegroundRegistration(id: string, raw: UnknownRecord): BattlegroundRegistration {
  const lead = isRecord(raw.lead) ? raw.lead : {};
  const members = getMembers(raw);
  const leadRollNo = normalizeRollNo(
    raw.leadRollNo ?? raw.leadRoll ?? lead.rollNo ?? lead.roll,
  );

  const allRollNumbers = [leadRollNo, ...members.map((member) => member.rollNo)].filter(Boolean);
  const storedMorning = rollNumbers(raw.morningPresent ?? raw.morningAttendanceRolls);
  const storedAfternoon = rollNumbers(raw.afternoonPresent ?? raw.afternoonAttendanceRolls);
  const morningAttendance = raw.morningAttendance === true || storedMorning.length > 0;
  const afternoonAttendance = raw.afternoonAttendance === true || storedAfternoon.length > 0;

  return {
    id,
    teamName: stringValue(raw.teamName, "Unnamed Team"),
    teamSize: (numberValue(raw.teamSize) ?? allRollNumbers.length) || members.length + 1,
    leadName: stringValue(raw.leadName ?? lead.name, "Unknown Lead"),
    leadRollNo,
    leadPhone: stringValue(raw.leadPhone ?? lead.phone),
    ...(stringValue(raw.leadBranch ?? lead.branch) && { leadBranch: stringValue(raw.leadBranch ?? lead.branch) }),
    ...(stringValue(raw.leadYear ?? lead.year) && { leadYear: stringValue(raw.leadYear ?? lead.year) }),
    ...(stringValue(raw.leadSection ?? lead.section) && { leadSection: stringValue(raw.leadSection ?? lead.section) }),
    bgId: stringValue(raw.bgId ?? raw.battlegroundId, id),
    status: stringValue(raw.status ?? raw.paymentStatus, "pending").toLowerCase(),
    ...(stringValue(raw.paymentStatus) && { paymentStatus: stringValue(raw.paymentStatus).toLowerCase() }),
    ...(numberValue(raw.fee ?? raw.amount) !== undefined && { fee: numberValue(raw.fee ?? raw.amount) }),
    ...(stringValue(raw.transactionId ?? raw.utr) && { transactionId: stringValue(raw.transactionId ?? raw.utr) }),
    ...(stringValue(raw.paymentScreenshot ?? raw.screenshotUrl) && {
      paymentScreenshot: stringValue(raw.paymentScreenshot ?? raw.screenshotUrl),
    }),
    ...(stringValue(raw.upiId) && { upiId: stringValue(raw.upiId) }),
    ...(stringValue(raw.ticketId) && { ticketId: stringValue(raw.ticketId) }),
    timestamp: serializeTimestamp(raw.timestamp ?? raw.registeredAt ?? raw.createdAt),
    members,
    morningPresent: storedMorning.length > 0 ? storedMorning : (raw.morningAttendance === true ? allRollNumbers : []),
    afternoonPresent: storedAfternoon.length > 0 ? storedAfternoon : (raw.afternoonAttendance === true ? allRollNumbers : []),
    morningAttendance,
    afternoonAttendance,
    attendance: raw.attendance === true || morningAttendance || afternoonAttendance,
    ...(raw.certificateIssued === true && { certificateIssued: true }),
  };
}

export function getRegistrationRollNumbers(raw: UnknownRecord) {
  const lead = isRecord(raw.lead) ? raw.lead : {};
  const members = Array.isArray(raw.members) ? raw.members.filter(isRecord) : [];
  return Array.from(new Set([
    normalizeRollNo(raw.leadRollNo ?? raw.leadRoll ?? lead.rollNo ?? lead.roll),
    ...members.map(getRollNumber),
  ].filter(Boolean)));
}

