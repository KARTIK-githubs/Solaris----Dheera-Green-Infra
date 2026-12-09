import { CommunityProject } from '../models/CommunityProject.js';
import { CommunityMember } from '../models/CommunityMember.js';
import { logAuditEvent } from '../services/auditService.js';
import { INITIAL_COMMUNITY } from '../../src/data/mockData.js';

/**
 * Idempotent database seeder for Solaris local development & testing.
 * Seeds Gulmohar Enclave RWA cohort with synthetic demo records if not already populated.
 */
export async function seedDatabase(options: { repairFixture?: boolean; actorId?: string } = {}): Promise<{ projectSeeded: boolean; membersSeeded: number }> {
  await Promise.all([CommunityProject.init(), CommunityMember.init()]);
  const now = new Date();
  const project = {
    createdAt: now, updatedAt: now,
    projectId: INITIAL_COMMUNITY.id,
    name: INITIAL_COMMUNITY.name,
    location: INITIAL_COMMUNITY.location,
    coordinatorName: INITIAL_COMMUNITY.coordinatorName,
    coordinatorRole: INITIAL_COMMUNITY.coordinatorRole,
    status: INITIAL_COMMUNITY.status,
    currentStep: INITIAL_COMMUNITY.currentStep,
    totalSteps: INITIAL_COMMUNITY.totalSteps,
    proposedCapacityKw: INITIAL_COMMUNITY.proposedCapacityKw,
    totalRoofAreaSqFt: INITIAL_COMMUNITY.totalRoofAreaSqFt,
    shadowFreePercentage: INITIAL_COMMUNITY.shadowFreePercentage,
    grossOutlayInr: INITIAL_COMMUNITY.grossOutlayInr,
    subsidyEligibleInr: INITIAL_COMMUNITY.subsidyEligibleInr,
    netTargetInr: INITIAL_COMMUNITY.netTargetInr,
    totalCommittedInr: INITIAL_COMMUNITY.totalCommittedInr,
    committedMembersCount: INITIAL_COMMUNITY.committedMembersCount,
    totalEligibleFlats: INITIAL_COMMUNITY.totalEligibleFlats,
    isSynthetic: true // Server-enforced synthetic demo flag
  };
  const header = await CommunityProject.updateOne(
    { projectId: project.projectId }, { $setOnInsert: project }, { upsert: true, timestamps: false }
  );
  if (!options.repairFixture && await CommunityMember.exists({})) {
    return { projectSeeded: header.upsertedCount > 0, membersSeeded: 0 };
  }
  const memberDocs = INITIAL_COMMUNITY.members.map((m) => ({
    createdAt: now, updatedAt: now,
    memberId: m.id,
    flatNumber: m.flatNumber,
    tower: m.tower,
    ownerName: m.ownerName,
    caNumber: m.caNumber,
    sanctionedLoadKw: m.sanctionedLoadKw,
    monthlyConsumptionKwh: m.monthlyConsumptionKwh,
    monthlyBillInr: m.monthlyBillInr,
    maxUpfrontBudgetInr: m.maxUpfrontBudgetInr,
    allocatedKw: m.allocatedKw,
    allocationPercentage: m.allocationPercentage,
    allocatedKwhPerMonth: m.allocatedKwhPerMonth,
    depositPaidInr: m.depositPaidInr,
    status: m.status,
    consentSigned: m.consentSigned,
    tier: m.tier,
    isSynthetic: true // Server-enforced synthetic demo flag
  }));

  const seeded = await CommunityMember.bulkWrite(memberDocs.map(member => ({
    updateOne: {
      filter: { memberId: member.memberId },
      update: { $setOnInsert: member },
      upsert: true,
      timestamps: false
    }
  })));
  const membersSeeded = seeded.upsertedCount;
  if (membersSeeded) {
    await logAuditEvent({
      action: 'SYSTEM_INITIALIZATION',
      category: 'system',
      details: `Initialized database with ${membersSeeded} synthetic member records for Gulmohar Enclave cohort.`,
      actor: options.actorId ?? 'Database Seeder'
    });
  }

  return { projectSeeded: header.upsertedCount > 0, membersSeeded };
}
