// Cố ý vi phạm AD-10: event-access không được import organizer (organizer ← event ← event-access, không vòng ngược).
import { organizerName } from '../organizer/index.js';

export const owner = organizerName;
export const eventAccessName = 'event-access';
