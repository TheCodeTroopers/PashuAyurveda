import { cookies } from "next/headers";
import { createServerSupabaseClient } from "./server";
import { isSupabaseConfigured } from "./config";
import {
  normalizeUserRole,
  type AuthSessionState,
  type UserProfile,
  type UserRole,
} from "../types";

export const DEMO_ROLE_COOKIE = "pashu_demo_role";

export async function getServerSessionState(): Promise<AuthSessionState> {
  if (!isSupabaseConfigured()) {
    const cookieStore = await cookies();
    const rawDemo = cookieStore.get(DEMO_ROLE_COOKIE)?.value;
    const role: UserRole = normalizeUserRole(rawDemo);

    const demoNames: Record<UserRole, { name: string; title: string }> = {
      user: { name: "Public Practitioner", title: "Public Reader (Preview)" },
      admin: { name: "Dr. Ravi Bhat", title: "Repository Admin (Preview)" },
    };

    return {
      configured: false,
      user: {
        id: "preview-user",
        email: "preview@pashu-ayurveda.local",
      },
      profile: {
        id: "preview-user",
        email: "preview@pashu-ayurveda.local",
        full_name: demoNames[role].name,
        title: demoNames[role].title,
        role,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      role,
      isDemoPreview: true,
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      configured: false,
      user: null,
      profile: null,
      role: "user",
      isDemoPreview: false,
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      configured: true,
      user: null,
      profile: null,
      role: "user",
      isDemoPreview: false,
    };
  }

  const { data: profileData, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.warn("Failed to fetch user profile for RBAC:", profileError.message);
  }

  const rawProfile = (profileData as UserProfile | null) ?? null;
  const role: UserRole = normalizeUserRole(rawProfile?.role);
  const profile: UserProfile | null = rawProfile
    ? { ...rawProfile, role }
    : null;

  return {
    configured: true,
    user: {
      id: user.id,
      email: user.email ?? "",
    },
    profile,
    role,
    isDemoPreview: false,
  };
}
