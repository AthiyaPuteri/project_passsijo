/** Pengganti expo-notifications di tes: jadwal di memori. Seperti iOS, waktu yang sudah lewat ditolak. */
export const planned = [];
export let dismissed = 0;
export let cleared = 0;
export const AndroidImportance = { NONE: 2, HIGH: 6 };
export const SchedulableTriggerInputTypes = { DATE: 'date' };
export const cancelAllScheduledNotificationsAsync = async () => void planned.splice(0);
export const getAllScheduledNotificationsAsync = async () => [...planned];
export const cancelScheduledNotificationAsync = async (identifier) => {
  planned.splice(planned.findIndex((item) => item.identifier === identifier), 1);
};
let lastId = 0;
export const scheduleNotificationAsync = async (request) => {
  if (request.trigger.date <= Date.now()) throw new Error('time interval must be greater than 0');
  planned.push({ ...request, identifier: String((lastId += 1)) });
};
export const clearLastNotificationResponse = () => void (cleared += 1);
export const dismissAllNotificationsAsync = async () => void (dismissed += 1);
/** Seperti Expo Go di Android (expo/expo#53907). */
export const setNotificationChannelAsync = async () => {
  throw new Error('NullPointerException');
};
