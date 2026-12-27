/** Tells our server a price or shop detail changed, so customers see it on their next page load. */
export const shopChanged = () => void fetch("/api/owner/changed", { method: "POST", keepalive: true }).catch(() => {});
