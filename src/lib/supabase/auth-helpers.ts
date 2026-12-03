import { cookies } from "next/headers";
import { createServerSupabaseClient } from "./server";
import { isSupabaseConfigured } from "./config";
import { AuthSessionState, UserProfile, UserRole } from "../types";

export const DEMO_ROLE_COOKIE = "pashu_demo_role";

const VALID_ROLES: UserRole[] = ["viewer", "editor", "reviewer", "admin"];

export async function getServerSessionState(): Promise<AuthSessionState> {
  if (!isSupabaseConfigured()) {
    const cookieStore = await cookies();
    const rawDemo = cookieStore.get(DEMO_ROLE_COOKIE)?.value as UserRole | undefined;
    const role: UserRole =
      rawDemo && VALID_ROLES.includes(rawDemo) ? rawDemo : "viewer";

    const demoNames: Record<UserRole, { name: string; title: string }> = {
      viewer: { name: "Guest Practitioner", title: "Field Veterinarian (Preview)" },
      editor: { name: "Dr. Meera Kulkarni", title: "Ayurvedic Clinician (Preview)" },
      reviewer: { name: "Dr. Anand Sharma", title: "Senior Reviewer (Preview)" },
      admin: { name: "Dr. Ravi Bhat", title: "Chief Editor & Admin (Preview)" },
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
      role: "viewer",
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
      role: "viewer",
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

  const profile = (profileData as UserProfile | null) ?? null;
  const role: UserRole =
    profile?.role && VALID_ROLES.includes(profile.role)
      ? profile.role
      : "viewer";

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
