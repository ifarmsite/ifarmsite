
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const respond = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return respond({ error: "Method not allowed" }, 405);
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return respond({ error: "Please sign in" }, 401);
    }

    const token = authHeader.slice(7);

    const authClient = createClient(SUPABASE_URL, ANON_KEY);

    const { data: authData, error: authError } =
      await authClient.auth.getUser(token);

    if (authError || !authData.user) {
      return respond({ error: "Invalid login session" }, 401);
    }

    const adminId = authData.user.id;

    const service = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    const { data: adminProfile, error: adminError } = await service
      .from("profiles")
      .select("is_admin")
      .eq("id", adminId)
      .single();

    if (adminError || adminProfile?.is_admin !== true) {
      return respond({ error: "Administrator access required" }, 403);
    }

    const body = await req.json();

    // =====================================
    // DELETE USER ACCOUNT
    // =====================================

    if (body.action === "delete_user") {
      const userId = String(body.user_id || "").trim();

      if (!userId) {
        return respond({ error: "User ID is required" }, 400);
      }

      // Never allow an administrator to delete their own account.
      if (userId === adminId) {
        return respond({
          error: "You cannot delete your own administrator account."
        }, 403);
      }

      // Check that the target account exists and is not an administrator.
      const { data: targetProfile, error: targetError } = await service
        .from("profiles")
        .select("id, is_admin")
        .eq("id", userId)
        .maybeSingle();

      if (targetError) throw targetError;

      if (!targetProfile) {
        return respond({ error: "User account was not found." }, 404);
      }

      if (targetProfile.is_admin === true) {
        return respond({
          error: "Administrator accounts cannot be deleted using this action."
        }, 403);
      }

      // Delete the actual Supabase Authentication account.
      // Database foreign-key cascades handle related records where configured.
      const { error: deleteError } =
        await service.auth.admin.deleteUser(userId);

      if (deleteError) throw deleteError;

      return respond({
        success: true,
        message: "User account deleted successfully."
      });
    }

    // =====================================
    // LIST USERS
    // =====================================

    if (body.action === "list_users") {
      const users: any[] = [];
      let page = 1;

      while (true) {
        const { data, error } = await service.auth.admin.listUsers({
          page,
          perPage: 100,
        });

        if (error) throw error;

        users.push(...data.users);

        if (data.users.length < 100) break;

        page++;

        if (page > 100) break;
      }

      const ids = users.map((u) => u.id);
      const profiles: any[] = [];
      const wallets: any[] = [];

      for (let i = 0; i < ids.length; i += 100) {
        const batch = ids.slice(i, i + 100);

        const [p, w] = await Promise.all([
          service.from("profiles")
            .select("id, full_name, phone, is_admin")
            .in("id", batch),

          service.from("wallets")
            .select("user_id, balance")
            .in("user_id", batch),
        ]);

        if (p.error) throw p.error;
        if (w.error) throw w.error;

        profiles.push(...(p.data || []));
        wallets.push(...(w.data || []));
      }

      const profileMap = new Map(profiles.map((p) => [p.id, p]));
      const walletMap = new Map(wallets.map((w) => [w.user_id, w]));

      const result = users.map((u) => {
        const profile: any = profileMap.get(u.id) || {};
        const wallet: any = walletMap.get(u.id) || {};

        return {
          id: u.id,
          email: u.email || "",
          full_name: profile.full_name || "",
          phone: profile.phone || "",
          balance: Number(wallet.balance || 0),
          created_at: u.created_at,
          is_admin: profile.is_admin === true,
        };
      });

      return respond({ users: result });
    }

    // =====================================
    // ADJUST WALLET
    // =====================================

    if (body.action === "adjust_wallet") {
      const userId = String(body.user_id || "");
      const type = String(body.type || "");
      const amount = Number(body.amount);
      const reason = String(body.reason || "").trim();
      const reference = String(body.reference || "").trim();

      if (!userId || !["credit", "debit"].includes(type)) {
        return respond({
          error: "Invalid user or transaction type"
        }, 400);
      }

      if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
        return respond({ error: "Enter a valid amount" }, 400);
      }

      if (reason.length < 3 || reason.length > 500) {
        return respond({ error: "Enter a transaction reason" }, 400);
      }

      const { data, error } = await service.rpc("admin_adjust_wallet", {
        p_user_id: userId,
        p_amount: amount,
        p_type: type,
        p_reason: reason,
        p_reference: reference,
        p_admin_id: adminId,
      });

      if (error) throw error;

      return respond(data);
    }

    // =====================================
    // USER TRANSACTION HISTORY
    // =====================================

    if (body.action === "user_transactions") {
      const userId = String(body.user_id || "");

      if (!userId) {
        return respond({ error: "User ID is required" }, 400);
      }

      const { data, error } = await service
        .from("wallet_transactions")
        .select(
          "id, type, amount, balance_before, balance_after, reason, reference, created_at"
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) throw error;

      return respond({ transactions: data || [] });
    }

    return respond({ error: "Unknown action" }, 400);

  } catch (error) {
    console.error(error);

    return respond({
      error: error instanceof Error ? error.message : "Server error"
    }, 500);
  }
});
