export type UserRole = 'Admin' | 'Dispatcher' | 'Driver';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  contact: string;
  car?: string | null;
  color?: string | null;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Kindergarten {
  id: number;
  name: string;
  address: string;
  contact: string;
  time: string; // "HH:mm" default delivery deadline
  total: number; // default/reference meals/crates
  latitude: number | null;
  longitude: number | null;
  googleMapsUrl: string;
  routeId: number | null;
  routeName: string | null;
  hasCoordinates: boolean;
  isIncomplete: boolean;
}

export interface SaveKindergartenPayload {
  name: string;
  address: string;
  contact: string;
  time: string;
  total: number;
  latitude: number | null;
  longitude: number | null;
  googleMapsUrl?: string;
}

export interface Driver {
  id: string;
  name: string;
  email: string;
  contact: string;
  car: string;
  color: string;
  lastLatitude?: number | null;
  lastLongitude?: number | null;
  locationUpdatedAt?: string | null;
  isOnline: boolean;
}

export interface CreateDriverPayload {
  name: string;
  email: string;
  password: string;
  contact: string;
  car: string;
  color?: string;
}

export interface UpdateDriverPayload {
  name: string;
  email: string;
  password?: string;
  contact: string;
  car: string;
  color?: string;
}

export interface Dispatcher {
  id: string;
  name: string;
  email: string;
  contact: string;
}

export interface CreateDispatcherPayload {
  name: string;
  email: string;
  password: string;
  contact: string;
}

export interface UpdateDispatcherPayload {
  name: string;
  email: string;
  password?: string;
  contact: string;
}

export interface CarDriverInfo {
  id: string;
  name: string;
  color: string;
}

export interface Car {
  id: number;
  name: string;
  numberPlate: string;
  driverId: string | null;
  driverName: string | null;
  drivers: CarDriverInfo[];
}

export interface SaveCarPayload {
  name: string;
  numberPlate: string;
  driverIds?: string[];
}

export type DeliveryAssignmentStatus = 'NoRoute' | 'RouteWithoutDriver' | 'Assigned';

export interface DeliveryAssignment {
  id: number;
  kindergartenId: number;
  kindergarten: Kindergarten;
  routeId: number | null;
  routeName: string | null;
  driverId: string | null;
  driverName: string | null;
  driverCar: string | null;
  driverColor?: string | null;
  deliveryDate: string; // "YYYY-MM-DD"
  deliveryTime: string; // date-specific HH:mm
  total: number; // date-specific Tot
  sequenceOrder: number;
  isDelivered: boolean;
  deliveredAt: string | null;
  assignmentStatus: DeliveryAssignmentStatus;
  isDriverOverride?: boolean;
  routeDriverName?: string | null;
}

export interface DriverDailySchedule {
  deliveryDate: string;
  hasImportedDeliveries: boolean;
  assignedRouteId: number | null;
  assignedRouteName: string | null;
  routeKindergartenCount: number;
  stops: DeliveryAssignment[];
}

export interface DailyImportBatch {
  id: number;
  deliveryDate: string;
  detectedPdfDate: string | null;
  sourceFileName: string;
  importedAt: string;
  totalRows: number;
  createdKindergartensCount: number;
  matchedKindergartensCount: number;
}

export interface DayStatus {
  deliveryDate: string;
  hasImportedDeliveries: boolean;
  totalScheduled: number;
  noRouteCount: number;
  routeWithoutDriverCount: number;
  assignedCount: number;
  deliveredCount: number;
  lastImport: DailyImportBatch | null;
}

export interface RouteKindergarten {
  id: number;
  name: string;
  address: string;
  contact: string;
  time: string;
  total: number;
  latitude: number | null;
  longitude: number | null;
  hasCoordinates: boolean;
  isIncomplete: boolean;
  isScheduledForDate: boolean;
  scheduledTime: string | null;
  scheduledTotal: number | null;
  isDelivered: boolean;
  overrideDriverId?: string | null;
  overrideDriverName?: string | null;
}

export interface DeliveryRoute {
  id: number;
  name: string;
  kindergartenCount: number;
  scheduledCount: number;
  deliveredCount: number;
  assignedDriverId: string | null;
  assignedDriverName: string | null;
  assignedDriverCar: string | null;
  assignedDriverColor: string | null;
  kindergartens: RouteKindergarten[];
}

export interface RouteMoveConflict {
  requiresMoveConfirmation: boolean;
  kindergartenId: number;
  kindergartenName: string;
  currentRouteId: number | null;
  currentRouteName: string | null;
  targetRouteId: number;
  targetRouteName: string;
  message: string;
  concurrentChange: boolean;
}

export interface DailyRouteAssignment {
  id: number;
  deliveryDate: string;
  routeId: number;
  routeName: string;
  driverId: string;
  driverName: string;
  driverCar: string | null;
  driverColor: string;
  routeKindergartenCount: number;
  scheduledStopCount: number;
  deliveredCount: number;
}

export interface RouteAssignmentConflict {
  conflictType: string;
  message: string;
  driverExistingRouteId: number | null;
  driverExistingRouteName: string | null;
  routeExistingDriverId: string | null;
  routeExistingDriverName: string | null;
}

export interface CandidateMatch {
  kindergartenId: number;
  name: string;
  address: string;
  routeName: string | null;
  reason: string;
}

export interface ImportPreviewRow {
  rowIndex: number;
  status: 'Matched' | 'New' | 'Ambiguous' | 'Invalid' | 'Duplicate';
  name: string;
  address: string;
  contact: string;
  rawTime: string;
  normalizedTime: string | null;
  total: number | null;
  pageNumber: number;
  matchedKindergartenId: number | null;
  matchedKindergartenName: string | null;
  routeId: number | null;
  routeName: string | null;
  assignedDriverName: string | null;
  issues: string[];
  candidates: CandidateMatch[];
}

export interface RevisionDiffItem {
  deliveryAssignmentId: number;
  kindergartenId: number;
  kindergartenName: string;
  routeName: string | null;
  isDelivered: boolean;
  deliveryTime: string | null;
  total: number;
}

export interface RevisionDiff {
  hasExistingDeliveries: boolean;
  addedNames: string[];
  retained: RevisionDiffItem[];
  removedPending: RevisionDiffItem[];
  protectedCompletedRemovals: RevisionDiffItem[];
}

export interface RouteImportWarning {
  warningType: 'KindergartenNoRoute' | 'RouteNoDriver';
  message: string;
  kindergartenId: number | null;
  kindergartenName: string | null;
  routeId: number | null;
  routeName: string | null;
}

export interface PdfImportPreviewResponse {
  success: boolean;
  errorMessage: string | null;
  sourceFileName: string;
  kitchenHeading: string | null;
  detectedDate: string | null;
  selectedDate: string;
  hasDateMismatch: boolean;
  totalParsedRows: number;
  reportedTotaltSum: number | null;
  parsedTotaltSum: number;
  warnings: string[];
  matched: ImportPreviewRow[];
  newKindergartens: ImportPreviewRow[];
  ambiguousOrInvalid: ImportPreviewRow[];
  duplicates: ImportPreviewRow[];
  routeWarnings: RouteImportWarning[];
  revisionDiff: RevisionDiff;
}

export interface RowResolutionRequest {
  rowIndex: number;
  action: 'MatchExisting' | 'CreateNew' | 'Skip';
  targetKindergartenId?: number | null;
  correctedName?: string | null;
  correctedAddress?: string | null;
  correctedTime?: string | null;
  correctedTotal?: number | null;
}

export interface PdfImportCommitResponse {
  success: boolean;
  deliveryDate: string;
  importedCount: number;
  matchedCount: number;
  createdKindergartensCount: number;
  addedDeliveriesCount: number;
  retainedDeliveriesCount: number;
  removedPendingCount: number;
  protectedCompletedCount: number;
  warnings: string[];
}
