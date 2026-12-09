const RAW_API_BASE =
  import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_BASE || '';
const API_BASE = RAW_API_BASE.replace(/\/+$/, '');

async function request(path, options = {}) {
  const defaultHeaders = options.body
    ? { 'Content-Type': 'application/json' }
    : {};

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...defaultHeaders,
      ...(options.headers || {}),
    },
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message = data?.error || data?.message || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}

export const api = {
  getStatus: () => request('/api/status'),
  getDashboard: () => request('/api/dashboard'),
  startMonitoring: () => request('/api/monitoring/start', { method: 'POST' }),
  stopMonitoring: () => request('/api/monitoring/stop', { method: 'POST' }),

  getPersons: () => request('/api/persons'),
  deletePerson: (id) => request(`/api/persons/${id}`, { method: 'DELETE' }),

  startRegistration: (payload) =>
    request('/api/persons/register/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  captureRegistrationSample: () =>
    request('/api/persons/register/capture', { method: 'POST' }),
  finishRegistration: () =>
    request('/api/persons/register/finish', { method: 'POST' }),
  cancelRegistration: () =>
    request('/api/persons/register/cancel', { method: 'POST' }),
  getRegistrationStatus: () => request('/api/persons/register/status'),
  registerDirect: (payload) =>
    request('/api/persons/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEvents: ({ search = '', eventType = '', status = '', page = 1, pageSize = 15 } = {}) => {
    const params = new URLSearchParams({
      search,
      event_type: eventType,
      status,
      page: String(page),
      page_size: String(pageSize),
    });
    return request(`/api/events?${params.toString()}`);
  },
  getEventsExportUrl: ({ search = '', eventType = '', status = '' } = {}) => {
    const params = new URLSearchParams({
      search,
      event_type: eventType,
      status,
    });
    return `${API_BASE}/api/events/export?${params.toString()}`;
  },

  getAlerts: (status = '') => {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return request(`/api/alerts${query}`);
  },
  acknowledgeAlert: (id, acknowledgedBy = 'Operator') =>
    request(`/api/alerts/${id}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ acknowledged_by: acknowledgedBy }),
    }),

  getSettings: () => request('/api/settings'),
  updateSettings: (payload) =>
    request('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  videoFeedUrl: `${API_BASE}/api/video_feed`,
  registrationFeedUrl: `${API_BASE}/api/registration_feed`,
  personImageUrl: (urlPath) => (urlPath ? `${API_BASE}${urlPath}` : null),
};
