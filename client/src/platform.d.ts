export {};
declare global {
  interface Window {
    __APP_CONFIG__?: { passwordLogin: boolean; setupEnabled: boolean; clerkPublishableKey: string | null; otherIndustriesDate?: string | null };
  }
}
