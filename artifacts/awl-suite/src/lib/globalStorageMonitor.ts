// Global storage monitor for the entire AWL Creative Suite
// Monitors total localStorage usage across all apps and returns percentage used

export const calculateGlobalStorageUsage = (): number => {
  let totalBytes = 0;
  const quota = 5 * 1024 * 1024; // 5MB typical browser limit

  // Calculate total bytes used by ALL localStorage keys (all AWL apps)
  for (let key in localStorage) {
    if (localStorage.hasOwnProperty(key)) {
      totalBytes += localStorage.getItem(key)?.length || 0;
    }
  }

  return Math.min(100, (totalBytes / quota) * 100);
};

export const getStorageColorClass = (percentUsed: number): string => {
  if (percentUsed > 90) return "bg-red-600";
  if (percentUsed > 70) return "bg-orange-500";
  return "bg-green-600";
};
