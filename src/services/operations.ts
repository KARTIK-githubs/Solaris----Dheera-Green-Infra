export type QuoteDraft = {
  version: number;
  equipmentPaise: number;
  installationPaise: number;
  discountPaise: number;
  taxBps: number;
  subsidyPaise: number;
  assumptions: string;
  terms: string;
  validThrough: string;
};

export type Activity = { at: string; message: string };
type Quote = Omit<QuoteDraft, 'version'> & {
  revision: number;
  state: string;
  outcome?: string;
  taxPaise: number;
  totalPaise: number;
  createdAt: string;
  assessment: {
    id: string; createdAt: string; capacityKw: number; annualGenerationKwh: number;
    monthlySavingsInr: number; paybackYears?: number;
  };
};

export type QuoteBook = { version?: number; revisions: Quote[]; history?: Activity[]; eligible: boolean; hasProject: boolean };

export type Installation = {
  id: string;
  location: string;
  stage: string;
  revision: number;
  employeeId?: string;
  version?: number;
  milestones: { stage: string; due?: string; reachedAt?: string; update?: string }[];
  history: Activity[];
  documents: { id: string; kind: string; name: string; mime: string; size: number; hasFile: boolean; canArchive: boolean }[];
};

export type Maintenance = {
  id: string;
  ticketId: string;
  projectId: string;
  description: string;
  category: string;
  urgency: string;
  preferredDate?: string;
  status: string;
  resolutionNotes?: string;
  employeeId?: string;
  version?: number;
  updates: Activity[];
};

export type Notice = Activity & { id: string; source: string };

export type OperationsSummary = {
  pipeline: { stage: string; count: number }[];
  unassigned?: number;
  pendingQuotes: number;
  quoteQueue: { id: string; location: string; revision: number; validThrough: string }[];
  activeInstallations: number;
  openMaintenance: number;
  assessments?: number;
};
