// Vite exposes env vars prefixed with VITE_
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';
const WS_BASE_URL = import.meta.env.VITE_WS_BASE_URL;

/**
 * Build a WebSocket URL for a given path, handling protocol detection for production.
 */
export function getWebSocketUrl(path: string): string {
  if (WS_BASE_URL) return `${WS_BASE_URL}${path}`;
  // Auto-detect from current page URL
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host;
  return `${protocol}//${host}/api/v1${path}`;
}

const BASE_URL = API_BASE_URL;

interface ProjectPayload {
  name: string;
  description: string;
}

interface SettingsPayload {
  oauth_token?: string;
  max_retries?: number;
  confidence_threshold?: number;
  auto_learn?: boolean;
  ai_model?: string;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    throw new Error(`API error: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

export interface CompanyPayload {
  name: string;
  org_number: string;
  sector: string;
  notes?: string;
}

export interface CompanyResponse extends CompanyPayload {
  id: string;
  pdf_count: number;
  years_covered: number[];
  processing_status: string;
}

export interface SectorPayload {
  id: string;
  label: string;
  color: string;
}

export const api = {
  healthCheck: () => request<{ status: string }>('/health'),

  getProject: () => request<ProjectPayload>('/project'),

  createProject: (data: ProjectPayload) =>
    request<ProjectPayload>('/project', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getSettings: () => request<SettingsPayload>('/settings'),

  updateSettings: (data: SettingsPayload) =>
    request<SettingsPayload>('/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  testAIConnection: () =>
    request<{ success: boolean; mode: string; model: string; error: string | null }>('/settings/test-connection', {
      method: 'POST',
    }),

  getSectors: () => request<SectorPayload[]>('/sectors'),

  createSector: (data: Omit<SectorPayload, 'id'> & { id?: string }) =>
    request<SectorPayload>('/sectors', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  deleteSector: (id: string) =>
    request<void>(`/sectors/${id}`, { method: 'DELETE' }),

  getCompanies: (params?: { sector?: string; search?: string; page?: number }) => {
    const qs = new URLSearchParams();
    if (params?.sector) qs.set('sector', params.sector);
    if (params?.search) qs.set('search', params.search);
    if (params?.page) qs.set('page', String(params.page));
    const query = qs.toString();
    return request<CompanyResponse[]>(`/companies${query ? `?${query}` : ''}`);
  },

  createCompany: (data: CompanyPayload) =>
    request<CompanyResponse>('/companies', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCompany: (id: string, data: CompanyPayload) =>
    request<CompanyResponse>(`/companies/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteCompany: (id: string) =>
    request<void>(`/companies/${id}`, { method: 'DELETE' }),

  bulkImportCompanies: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return fetch(`${BASE_URL}/companies/bulk`, {
      method: 'POST',
      body: formData,
    }).then((res) => {
      if (!res.ok) throw new Error(`API error: ${res.status}`);
      return res.json();
    });
  },

  // PDF endpoints
  uploadCompanyPDFs: (companyId: string, files: File[]) => {
    const formData = new FormData();
    files.forEach((f) => formData.append('files', f));
    return fetch(`${BASE_URL}/companies/${companyId}/pdfs`, {
      method: 'POST',
      body: formData,
    }).then((res) => {
      if (!res.ok) throw new Error(`API error: ${res.status}`);
      return res.json();
    });
  },

  getCompanyPDFs: (companyId: string) =>
    request<any[]>(`/companies/${companyId}/pdfs`),

  deletePDF: (pdfId: string) =>
    request<void>(`/pdfs/${pdfId}`, { method: 'DELETE' }),

  getPDFPreview: (pdfId: string) =>
    `${BASE_URL}/pdfs/${pdfId}/preview`,

  uploadBulkInbox: (files: File[]) => {
    const formData = new FormData();
    files.forEach((f) => formData.append('files', f));
    return fetch(`${BASE_URL}/pdfs/bulk-inbox`, {
      method: 'POST',
      body: formData,
    }).then((res) => {
      if (!res.ok) throw new Error(`API error: ${res.status}`);
      return res.json();
    });
  },

  confirmBulkInbox: (assignments: Array<{ pdf_id: string; company_id: string; year: number }>) =>
    request<{ imported: number }>('/pdfs/bulk-inbox/confirm', {
      method: 'POST',
      body: JSON.stringify({ assignments }),
    }),

  getCompanyCompleteness: (companyId: string) =>
    request<any>(`/companies/${companyId}/completeness`),

  // Pipeline endpoints
  startPipeline: (params: { company_ids?: string[]; mode: 'full' | 'retry_failed_only' }) =>
    request<{ status: string }>('/pipeline/start', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  pausePipeline: () =>
    request<{ status: string }>('/pipeline/pause', { method: 'POST' }),

  resumePipeline: () =>
    request<{ status: string }>('/pipeline/resume', { method: 'POST' }),

  cancelPipeline: () =>
    request<{ status: string }>('/pipeline/cancel', { method: 'POST' }),

  getPipelineStatus: () =>
    request<any>('/pipeline/status'),

  getPipelineLog: (limit?: number) => {
    const qs = limit ? `?limit=${limit}` : '';
    return request<any[]>(`/pipeline/log${qs}`);
  },

  getCompanyData: (companyId: string) =>
    request<any>(`/companies/${companyId}/data`),

  updateFieldValue: (companyId: string, year: number, data: {
    field_key: string;
    field_category: string;
    value: number | null;
    reason?: string;
  }) =>
    request<any>(`/companies/${companyId}/data/${year}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  createBlankYear: (companyId: string, year: number) =>
    request<any>(`/companies/${companyId}/data/${year}/create`, { method: 'POST' }),

  revalidateYear: (companyId: string, year: number) =>
    request<any>(`/companies/${companyId}/data/${year}/revalidate`, { method: 'POST' }),

  getYearValidation: (companyId: string, year: number) =>
    request<any>(`/companies/${companyId}/data/${year}/validation`),

  // Review endpoints
  getReviewQueue: (params?: { company_id?: string; sort?: string }) => {
    const qs = new URLSearchParams();
    if (params?.company_id) qs.set('company_id', params.company_id);
    if (params?.sort) qs.set('sort', params.sort);
    const query = qs.toString();
    return request<any[]>(`/review/queue${query ? `?${query}` : ''}`);
  },

  getPDFValidation: (pdfId: string) =>
    request<any>(`/pdfs/${pdfId}/validation`),

  getPDFExtractedData: (pdfId: string) =>
    request<any>(`/pdfs/${pdfId}/extracted-data`),

  correctFieldValue: (companyId: string, year: number, data: {
    field_path: string;
    old_value: number;
    new_value: number;
    reason: string;
  }) =>
    request<any>(`/companies/${companyId}/data/${year}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  approveReview: (pdfId: string) =>
    request<{ status: string }>(`/review/${pdfId}/approve`, { method: 'POST' }),

  reprocessPDF: (pdfId: string, hint?: string) =>
    request<{ status: string }>(`/review/${pdfId}/reprocess`, {
      method: 'POST',
      body: JSON.stringify({ hint }),
    }),

  getValidationSummary: () =>
    request<any>('/validation/summary'),

  // Knowledge Base endpoints
  getKnowledgeBase: () =>
    request<any>('/knowledge-base'),

  getTermMappings: () =>
    request<any[]>('/knowledge-base/terms'),

  addTermMapping: (data: { term: string; maps_to: string; category: string; note?: string }) =>
    request<any>('/knowledge-base/terms', { method: 'POST', body: JSON.stringify(data) }),

  deleteTermMapping: (term: string) =>
    request<void>(`/knowledge-base/terms/${encodeURIComponent(term)}`, { method: 'DELETE' }),

  getLessons: () =>
    request<any[]>('/knowledge-base/lessons'),

  addLessonAPI: (data: { category: string; issue: string; solution: string }) =>
    request<any>('/knowledge-base/lessons', { method: 'POST', body: JSON.stringify(data) }),

  updateLessonAPI: (id: string, data: any) =>
    request<any>(`/knowledge-base/lessons/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  deleteLessonAPI: (id: string) =>
    request<void>(`/knowledge-base/lessons/${id}`, { method: 'DELETE' }),

  rateLessonAPI: (id: string, useful: boolean) =>
    request<any>(`/knowledge-base/lessons/${id}/rate`, { method: 'POST', body: JSON.stringify({ useful }) }),

  getErrorPatterns: () =>
    request<any[]>('/knowledge-base/errors'),

  getTemplates: () =>
    request<any[]>('/knowledge-base/templates'),

  getKBStats: () =>
    request<any>('/knowledge-base/stats'),

  exportKnowledgeBase: () =>
    request<any>('/knowledge-base/export', { method: 'POST' }),

  resetKnowledgeBase: () =>
    request<any>('/knowledge-base/reset', { method: 'POST' }),

  // Export endpoints
  createExport: (params: {
    formats: string[];
    company_ids?: string[];
    include_validation_log: boolean;
    include_data_dictionary: boolean;
    csv_format?: string;
  }) =>
    request<{ export_id: string }>('/export', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  getExport: (exportId: string) =>
    request<any>(`/export/${exportId}`),

  getExportFileUrl: (exportId: string, filename: string) =>
    `${BASE_URL}/export/${exportId}/download/${filename}`,

  getExportZipUrl: (exportId: string) =>
    `${BASE_URL}/export/${exportId}/download-all`,

  getExportHistory: () =>
    request<any[]>('/export/history'),

  deleteExport: (exportId: string) =>
    request<void>(`/export/${exportId}`, { method: 'DELETE' }),
};
