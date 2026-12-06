import {
  AuthResponse,
  Car,
  CreateDispatcherPayload,
  CreateDriverPayload,
  DailyRouteAssignment,
  DayStatus,
  DeliveryAssignment,
  DeliveryRoute,
  Dispatcher,
  Driver,
  DriverDailySchedule,
  Kindergarten,
  PdfImportCommitResponse,
  PdfImportPreviewResponse,
  RowResolutionRequest,
  SaveCarPayload,
  SaveKindergartenPayload,
  UpdateDispatcherPayload,
  UpdateDriverPayload,
  User
} from '../types';

const API_BASE = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:5150' : '');

export class ApiError extends Error {
  status: number;
  body: any;

  constructor(message: string, status: number, body?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

function getAuthHeaders(includeJson = true): HeadersInit {
  const token = localStorage.getItem('matibox_token');
  return {
    ...(includeJson ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errorMessage = `Request failed (${res.status})`;
    let body: any = null;
    try {
      body = await res.json();
      if (body?.message) errorMessage = body.message;
      else if (body?.errorMessage) errorMessage = body.errorMessage;
    } catch {
      // ignore json parse errors
    }
    throw new ApiError(errorMessage, res.status, body);
  }
  if (res.status === 204) {
    return undefined as unknown as T;
  }
  const text = await res.text();
  if (!text) {
    return null as unknown as T;
  }
  return JSON.parse(text) as T;
}

export const api = {
  baseUrl: API_BASE,

  auth: {
    login: async (email: string, password: string): Promise<AuthResponse> => {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      return handleResponse<AuthResponse>(res);
    },
    me: async (): Promise<User> => {
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        headers: getAuthHeaders()
      });
      return handleResponse<User>(res);
    }
  },

  kindergartens: {
    getAll: async (): Promise<Kindergarten[]> => {
      const res = await fetch(`${API_BASE}/api/kindergartens`, {
        headers: getAuthHeaders()
      });
      return handleResponse<Kindergarten[]>(res);
    },
    create: async (payload: SaveKindergartenPayload): Promise<Kindergarten> => {
      const res = await fetch(`${API_BASE}/api/kindergartens`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      return handleResponse<Kindergarten>(res);
    },
    update: async (id: number, payload: SaveKindergartenPayload): Promise<Kindergarten> => {
      const res = await fetch(`${API_BASE}/api/kindergartens/${id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      return handleResponse<Kindergarten>(res);
    },
    delete: async (id: number): Promise<void> => {
      const res = await fetch(`${API_BASE}/api/kindergartens/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      return handleResponse<void>(res);
    }
  },

  routes: {
    getAll: async (date?: string): Promise<DeliveryRoute[]> => {
      const query = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(`${API_BASE}/api/routes${query}`, {
        headers: getAuthHeaders()
      });
      return handleResponse<DeliveryRoute[]>(res);
    },
    create: async (name: string): Promise<DeliveryRoute> => {
      const res = await fetch(`${API_BASE}/api/routes`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ name })
      });
      return handleResponse<DeliveryRoute>(res);
    },
    rename: async (id: number, name: string, date?: string): Promise<DeliveryRoute> => {
      const query = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(`${API_BASE}/api/routes/${id}${query}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ name })
      });
      return handleResponse<DeliveryRoute>(res);
    },
    delete: async (id: number): Promise<void> => {
      const res = await fetch(`${API_BASE}/api/routes/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      return handleResponse<void>(res);
    },
    addKindergarten: async (
      routeId: number,
      params: {
        kindergartenId: number;
        confirmMove?: boolean;
        expectedCurrentRouteId?: number | null;
      },
      date?: string
    ): Promise<DeliveryRoute> => {
      const query = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(`${API_BASE}/api/routes/${routeId}/kindergartens${query}`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(params)
      });
      return handleResponse<DeliveryRoute>(res);
    },
    removeKindergarten: async (
      routeId: number,
      kindergartenId: number,
      date?: string
    ): Promise<DeliveryRoute> => {
      const query = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(
        `${API_BASE}/api/routes/${routeId}/kindergartens/${kindergartenId}${query}`,
        {
          method: 'DELETE',
          headers: getAuthHeaders()
        }
      );
      return handleResponse<DeliveryRoute>(res);
    }
  },

  routeAssignments: {
    getByDate: async (date?: string): Promise<DailyRouteAssignment[]> => {
      const query = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(`${API_BASE}/api/route-assignments${query}`, {
        headers: getAuthHeaders()
      });
      return handleResponse<DailyRouteAssignment[]>(res);
    },
    assign: async (params: {
      deliveryDate: string;
      routeId: number;
      driverId: string | null;
    }): Promise<DailyRouteAssignment | null> => {
      const res = await fetch(`${API_BASE}/api/route-assignments`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(params)
      });
      return handleResponse<DailyRouteAssignment | null>(res);
    },
    unassign: async (date: string, routeId: number): Promise<void> => {
      const res = await fetch(
        `${API_BASE}/api/route-assignments?date=${encodeURIComponent(date)}&routeId=${routeId}`,
        {
          method: 'DELETE',
          headers: getAuthHeaders()
        }
      );
      return handleResponse<void>(res);
    }
  },

  imports: {
    previewPdf: async (
      file: File,
      selectedDate: string,
      targetDate?: string
    ): Promise<PdfImportPreviewResponse> => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('selectedDate', selectedDate);
      if (targetDate) {
        formData.append('targetDate', targetDate);
      }

      const res = await fetch(`${API_BASE}/api/imports/pdf/preview`, {
        method: 'POST',
        headers: getAuthHeaders(false),
        body: formData
      });
      return handleResponse<PdfImportPreviewResponse>(res);
    },
    commitPdf: async (params: {
      file: File;
      targetDate: string;
      confirmDateMismatch: boolean;
      applyRemovals: boolean;
      allowRemoveCompleted?: boolean;
      resolutions?: RowResolutionRequest[];
    }): Promise<PdfImportCommitResponse> => {
      const formData = new FormData();
      formData.append('file', params.file);
      formData.append('targetDate', params.targetDate);
      formData.append('confirmDateMismatch', String(params.confirmDateMismatch));
      formData.append('applyRemovals', String(params.applyRemovals));
      formData.append('allowRemoveCompleted', String(Boolean(params.allowRemoveCompleted)));
      if (params.resolutions && params.resolutions.length > 0) {
        formData.append('resolutionsJson', JSON.stringify(params.resolutions));
      }

      const res = await fetch(`${API_BASE}/api/imports/pdf/commit`, {
        method: 'POST',
        headers: getAuthHeaders(false),
        body: formData
      });
      return handleResponse<PdfImportCommitResponse>(res);
    }
  },

  drivers: {
    getAll: async (): Promise<Driver[]> => {
      const res = await fetch(`${API_BASE}/api/drivers`, {
        headers: getAuthHeaders()
      });
      return handleResponse<Driver[]>(res);
    },
    create: async (payload: CreateDriverPayload): Promise<Driver> => {
      const res = await fetch(`${API_BASE}/api/drivers`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      return handleResponse<Driver>(res);
    },
    update: async (id: string, payload: UpdateDriverPayload): Promise<Driver> => {
      const res = await fetch(`${API_BASE}/api/drivers/${id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      return handleResponse<Driver>(res);
    },
    updateColor: async (id: string, color: string): Promise<Driver> => {
      const res = await fetch(`${API_BASE}/api/drivers/${id}/color`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ color })
      });
      return handleResponse<Driver>(res);
    },
    updateLocation: async (latitude: number, longitude: number): Promise<Driver> => {
      const res = await fetch(`${API_BASE}/api/drivers/location`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ latitude, longitude })
      });
      return handleResponse<Driver>(res);
    },
    goOffline: async (): Promise<void> => {
      const res = await fetch(`${API_BASE}/api/drivers/offline`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      return handleResponse<void>(res);
    },
    delete: async (id: string): Promise<void> => {
      const res = await fetch(`${API_BASE}/api/drivers/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      return handleResponse<void>(res);
    }
  },

  dispatchers: {
    getAll: async (): Promise<Dispatcher[]> => {
      const res = await fetch(`${API_BASE}/api/dispatchers`, {
        headers: getAuthHeaders()
      });
      return handleResponse<Dispatcher[]>(res);
    },
    create: async (payload: CreateDispatcherPayload): Promise<Dispatcher> => {
      const res = await fetch(`${API_BASE}/api/dispatchers`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      return handleResponse<Dispatcher>(res);
    },
    update: async (id: string, payload: UpdateDispatcherPayload): Promise<Dispatcher> => {
      const res = await fetch(`${API_BASE}/api/dispatchers/${id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      return handleResponse<Dispatcher>(res);
    },
    delete: async (id: string): Promise<void> => {
      const res = await fetch(`${API_BASE}/api/dispatchers/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      return handleResponse<void>(res);
    }
  },

  cars: {
    getAll: async (): Promise<Car[]> => {
      const res = await fetch(`${API_BASE}/api/cars`, {
        headers: getAuthHeaders()
      });
      return handleResponse<Car[]>(res);
    },
    create: async (payload: SaveCarPayload): Promise<Car> => {
      const res = await fetch(`${API_BASE}/api/cars`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      return handleResponse<Car>(res);
    },
    update: async (id: number, payload: SaveCarPayload): Promise<Car> => {
      const res = await fetch(`${API_BASE}/api/cars/${id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      return handleResponse<Car>(res);
    },
    take: async (id: number, driverId?: string): Promise<Car> => {
      const res = await fetch(`${API_BASE}/api/cars/${id}/take`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ driverId })
      });
      return handleResponse<Car>(res);
    },
    drop: async (id: number, driverId?: string): Promise<Car> => {
      const res = await fetch(`${API_BASE}/api/cars/${id}/drop`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ driverId })
      });
      return handleResponse<Car>(res);
    },
    delete: async (id: number): Promise<void> => {
      const res = await fetch(`${API_BASE}/api/cars/${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      return handleResponse<void>(res);
    }
  },

  deliveries: {
    getByDate: async (date?: string): Promise<DeliveryAssignment[]> => {
      const query = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(`${API_BASE}/api/deliveries${query}`, {
        headers: getAuthHeaders()
      });
      return handleResponse<DeliveryAssignment[]>(res);
    },
    getMyDay: async (date?: string, driverId?: string): Promise<DriverDailySchedule> => {
      const params = new URLSearchParams();
      if (date) params.set('date', date);
      if (driverId) params.set('driverId', driverId);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`${API_BASE}/api/deliveries/my-day${qs}`, {
        headers: getAuthHeaders()
      });
      return handleResponse<DriverDailySchedule>(res);
    },
    getDayStatus: async (date?: string): Promise<DayStatus> => {
      const query = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(`${API_BASE}/api/deliveries/day-status${query}`, {
        headers: getAuthHeaders()
      });
      return handleResponse<DayStatus>(res);
    },
    reset: async (date?: string): Promise<DeliveryAssignment[]> => {
      const query = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(`${API_BASE}/api/deliveries/reset${query}`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      return handleResponse<DeliveryAssignment[]>(res);
    },
    optimize: async (params: {
      driverId?: string;
      date?: string;
      startLatitude?: number;
      startLongitude?: number;
    }): Promise<DeliveryAssignment[]> => {
      const res = await fetch(`${API_BASE}/api/deliveries/optimize`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(params)
      });
      return handleResponse<DeliveryAssignment[]>(res);
    },
    reorder: async (params: {
      driverId?: string;
      date?: string;
      orderedAssignmentIds: number[];
    }): Promise<DeliveryAssignment[]> => {
      const res = await fetch(`${API_BASE}/api/deliveries/reorder`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(params)
      });
      return handleResponse<DeliveryAssignment[]>(res);
    },
    toggleDelivered: async (id: number, isDelivered: boolean): Promise<DeliveryAssignment> => {
      const res = await fetch(`${API_BASE}/api/deliveries/${id}/toggle-delivered`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ isDelivered })
      });
      return handleResponse<DeliveryAssignment>(res);
    },
    transferDriver: async (
      id: number,
      params: {
        targetDriverId: string | null;
        mode: 'DriverOnly' | 'MoveToRoute';
        targetRouteId?: number | null;
      }
    ): Promise<DeliveryAssignment> => {
      const res = await fetch(`${API_BASE}/api/deliveries/${id}/transfer-driver`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(params)
      });
      return handleResponse<DeliveryAssignment>(res);
    }
  }
};
