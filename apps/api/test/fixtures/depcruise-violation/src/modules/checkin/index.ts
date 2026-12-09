// Được phép (Story 10.1): checkin → event-access qua index.ts. Không bị báo.
import { eventAccessName } from '../event-access/index.js';

export const scans = eventAccessName;
