import type { RooftopScenarioInput, SolarResource } from '../utils/solarScenario';
import type { OptimisationParams, SolarCalculationResult } from '../types';
import type { QuoteDraft, QuoteBook, Installation, Maintenance, Notice, OperationsSummary } from './operations';

export interface AccountSession {
  id: string;
  name: string;
  email: string;
  role: 'customer' | 'employee' | 'admin';
}

export interface ReleaseCapabilities {
  workspace: boolean;
  registration: boolean;
}

export interface ApiResponse<T = any> {
  success?: boolean;
  status?: string;
  data?: T;
  error?: string;
  httpStatus?: number;
  nextCursor?: string;
  database?: { status: string };
}

const API_BASE = typeof window !== 'undefined' ? '/api' : 'http://localhost:5000/api';

// A tab's stale UI cannot request records using another tab's new session.
let expectedAccountId: string | null = null;
let sessionInvalidated: (() => void) | undefined;

export function onApiSessionInvalidated(listener: () => void) {
  sessionInvalidated = listener;
  return () => {
    if (sessionInvalidated === listener) sessionInvalidated = undefined;
  };
}

export function setApiAccount(id: string | null) {
  expectedAccountId = id;
}

async function request<T = any>(path: string, method = 'GET', payload?: unknown): Promise<ApiResponse<T>> {
  const headers = new Headers();
  const accountId = expectedAccountId;
  const sessionBound = path === '/auth/logout' || (!path.startsWith('/auth/') && path !== '/health' &&
    path !== '/capabilities' && !path.startsWith('/solar-resource?'));
  if (accountId && sessionBound) headers.set('X-Solaris-Account', accountId);
  if (method !== 'GET') headers.set('X-Solaris-Request', '1');
  if (payload !== undefined) headers.set('Content-Type', 'application/json');
  try {
    const response = await fetch(API_BASE + path, {
      method,
      headers,
      body: payload === undefined ? undefined : JSON.stringify(payload),
      credentials: 'same-origin',
      signal: AbortSignal.timeout(23_000)
    });
    if (!response.headers.get('Content-Type')?.includes('application/json')) {
      return { success: false, httpStatus: response.status, error: 'The API did not return a JSON response.' };
    }
    const result = await response.json();
    if (!response.ok) {
      if (accountId && sessionBound && expectedAccountId === accountId
        && (response.status === 401 || (response.status === 409 && result.code === 'ACCOUNT_CHANGED'))) {
        sessionInvalidated?.();
      }
      return {
        success: false,
        httpStatus: response.status,
        error: typeof result.error === 'string' ? result.error : `Request failed (HTTP ${response.status}).`
      };
    }
    return { ...result, httpStatus: response.status };
  } catch {
    return { success: false, error: 'Could not reach the Solaris API. Try again.' };
  }
}

export type SavedAssessment = SolarCalculationResult & { _id: string; createdAt: string };

export type EnquiryInput = {
  kind: 'rooftop' | 'community';
  location: string;
  contact: 'account_email' | 'in_app';
  requirements: string;
  assessmentId?: string;
};
export type Enquiry = EnquiryInput & {
  id: string;
  stage: string;
  version?: number;
  createdAt: string;
  employeeId?: string;
  allowedStages?: string[];
  history?: { type: string; at: string; stage?: string; employeeId?: string; note?: string }[];
};
export type EnquiryAction = { employeeId: string } | { stage: string } | { note: string };
export type EnquiryEmployee = { id: string; name: string };

export const apiClient = {
  getCapabilities: () => request<ReleaseCapabilities>('/capabilities'),
  getOperationsSummary: () => request<OperationsSummary>('/workflows/summary'),
  getQuoteBook: (leadId: string) => request<QuoteBook>(`/workflows/leads/${encodeURIComponent(leadId)}/quotes`),
  draftQuote: (leadId: string, draft: QuoteDraft) =>
    request<QuoteBook>(`/workflows/leads/${encodeURIComponent(leadId)}/quotes`, 'POST', draft),
  decideQuote: (leadId: string, revision: number, decision: 'approve' | 'reject' | 'accept' | 'decline') =>
    request<QuoteBook>(`/workflows/leads/${encodeURIComponent(leadId)}/quotes/${revision}`, 'PATCH', { decision }),
  startInstallation: (leadId: string, revision: number) =>
    request<Installation>(`/workflows/leads/${encodeURIComponent(leadId)}/project`, 'POST', { revision }),
  getInstallations: (before?: string) => request<Installation[]>('/workflows/projects' + (before ? '?before=' + encodeURIComponent(before) : '')),
  updateInstallation: (id: string, payload: unknown) =>
    request<Installation>(`/workflows/projects/${encodeURIComponent(id)}`, 'PATCH', payload),
  registerDocument: (id: string, payload: unknown) =>
    request<Installation>(`/workflows/projects/${encodeURIComponent(id)}/documents`, 'POST', payload),
  archiveDocument: (id: string, documentId: string) =>
    request<Installation>(`/workflows/projects/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}`, 'PATCH', { action: 'archive' }),
  getMaintenance: (before?: string) => request<Maintenance[]>('/workflows/maintenance' + (before ? '?before=' + encodeURIComponent(before) : '')),
  openMaintenance: (projectId: string, payload: unknown) =>
    request<Maintenance>(`/workflows/projects/${encodeURIComponent(projectId)}/maintenance`, 'POST', payload),
  updateMaintenance: (id: string, payload: unknown) => request<Maintenance>(`/workflows/maintenance/${encodeURIComponent(id)}`, 'PATCH', payload),
  getNotifications: () => request<Notice[]>('/workflows/notifications'),
  getEnquiries: (status: string, before = '') => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (before) params.set('before', before);
    return request<Enquiry[]>('/workflows/leads?' + params);
  },
  getEnquiry: (id: string) => request<Enquiry>('/workflows/leads/' + encodeURIComponent(id)),
  createEnquiry: (payload: EnquiryInput & { requestId: string }) =>
    request<Enquiry>('/workflows/leads', 'POST', payload),
  updateEnquiry: (id: string, version: number, action: EnquiryAction) =>
    request<Enquiry>('/workflows/leads/' + encodeURIComponent(id), 'PATCH', { version, ...action }),
  getEnquiryEmployees: (before = '') =>
    request<EnquiryEmployee[]>('/workflows/employees' + (before ? '?before=' + encodeURIComponent(before) : '')),

  register: (name: string, email: string, password: string) =>
    request<AccountSession>('/auth/register', 'POST', { name, email, password }),
  login: (email: string, password: string) =>
    request<AccountSession>('/auth/login', 'POST', { email, password }),
  getSession: () => request<AccountSession>('/auth/session'),
  logout: () => request('/auth/logout', 'POST'),
  checkHealth: () => request('/health'),
  getSolarResource: (latitude: string, longitude: string) =>
    request<SolarResource>('/solar-resource?' + new URLSearchParams({ latitude, longitude })),
  getCommunity: () => request('/community'),
  updateMemberStatus: (memberId: string, status: string) =>
    request(`/community/members/${encodeURIComponent(memberId)}/status`, 'PATCH', { status }),
  solveOptimisation: (params: OptimisationParams) => request('/optimiser/solve', 'POST', params),
  saveAssessment: (inputs: unknown) => request<SavedAssessment>('/assessments', 'POST', inputs),
  getOptimisationRuns: () => request('/optimiser/runs'),
  getLatestAssessment: () => request<SavedAssessment | null>('/assessments/latest'),
  getAssessments: () => request<SavedAssessment[]>('/assessments'),
  getAuditLogs: () => request('/audit-logs'),
  explainRooftop: (scenario: RooftopScenarioInput, staffDraft = false) =>
    request<{ reply: string; isLiveModel: boolean }>('/ai/advice', 'POST', { scenario, staffDraft }),
  askAssistant: (prompt: string, context?: unknown) => request('/ai/assistant', 'POST', { prompt, context }),
  createServiceRequest: (payload: unknown) => request('/support/requests', 'POST', payload),
  getServiceRequests: (consumerNumber?: string) =>
    request('/support/requests' + (consumerNumber ? `?consumerNumber=${encodeURIComponent(consumerNumber)}` : '')),
  updateServiceRequestStatus: (ticketId: string, updates: unknown) =>
    request(`/support/requests/${encodeURIComponent(ticketId)}/status`, 'PATCH', updates)
};
