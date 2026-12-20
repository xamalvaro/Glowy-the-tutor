import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isAllowedEmail, parseAllowedEmails } from "./allowlist";

// Reads AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET and AUTH_SECRET from the environment.
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt" },
  // Auth.js sends every sign-in error here, instead of its plain built-in page.
  pages: { error: "/auth-error" },
  callbacks: {
    // Only allowed accounts get a session at all.
    signIn({ profile }) {
      if (profile?.email_verified !== true) return false;
      return isAllowedEmail(profile.email, parseAllowedEmails(process.env.ALLOWED_EMAILS));
    },
  },
});
