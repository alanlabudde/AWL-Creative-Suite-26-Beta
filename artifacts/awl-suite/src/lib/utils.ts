import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Clears ALL heavy cache data from the AWL Creative Suite apps
 * This targets ALL apps that store significant data in localStorage
 */
export function clearHeavyCache(): { keysCleared: number; bytesFreed: number } {
  let keysCleared = 0;
  let bytesFreed = 0;
  
  // Prefixes to match for ALL apps that store data
  const ALL_PREFIXES = [
    // App-16 (Substitute Teacher)
    "substitute_teacher_",
    // App-11 (Truchet Custom variants)
    "custom2_", "custom3_", "custom4!!!_",
    // App-8 (Truchet)
    "truchet-",
    // App-5
    "app5-",
    // App-12 (Heat Advisory)
    "app12-",
    // Raindrop Generator
    "raindrop-", "raindrop_",
  ];
  
  // Collect all keys first (can't modify localStorage while iterating)
  const keysToRemove: string[] = [];
  
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    
    // Check if key matches any of our prefixes
    const shouldRemove = ALL_PREFIXES.some(prefix => key.startsWith(prefix));
    if (shouldRemove) {
      keysToRemove.push(key);
    }
  }
  
  // Calculate bytes and remove keys
  keysToRemove.forEach(key => {
    const value = localStorage.getItem(key);
    if (value) {
      // Approximate byte calculation (UTF-16 = 2 bytes per char + key length)
      bytesFreed += (value.length + key.length) * 2;
    }
    localStorage.removeItem(key);
    keysCleared++;
  });
  
  return { keysCleared, bytesFreed };
}

/**
 * Format bytes to human-readable string
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
