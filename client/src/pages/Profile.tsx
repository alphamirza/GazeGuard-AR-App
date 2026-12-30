import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useSubscription } from "@/hooks/use-subscription";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Loader2, User, Lock, CreditCard, Shield, Check, Crown, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

export default function Profile() {
  const { user } = useAuth();
  const { data: subscription, isLoading: subLoading } = useSubscription();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [firstName, setFirstName] = useState(user?.firstName || "");
  const [lastName, setLastName] = useState(user?.lastName || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const updateProfileMutation = useMutation({
    mutationFn: async (data: { firstName?: string; lastName?: string }) => {
      const res = await apiRequest("PATCH", "/api/auth/profile", data);
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/auth/user"], data);
      toast({ title: "Profile updated", description: "Your name has been saved." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: async (data: { currentPassword: string; newPassword: string }) => {
      const res = await apiRequest("POST", "/api/auth/change-password", data);
      return res.json();
    },
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast({ title: "Password changed", description: "Your password has been updated." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const activateSubMutation = useMutation({
    mutationFn: async (plan: "monthly" | "yearly") => {
      const res = await apiRequest("POST", "/api/subscription/activate", { plan });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/subscription"] });
      toast({ title: "Subscription activated", description: "Your plan is now active." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const cancelSubMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/subscription/cancel");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/subscription"] });
      toast({ title: "Subscription cancelled", description: "Your plan has been cancelled." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const handleProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfileMutation.mutate({ firstName, lastName });
  };

  const handlePasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast({ title: "Error", description: "Passwords do not match.", variant: "destructive" });
      return;
    }
    changePasswordMutation.mutate({ currentPassword, newPassword });
  };

  const isSubscriptionActive = subscription?.isActive;
  const isTrialActive = subscription?.status === "trial" && subscription?.isActive;
  const isPaid = subscription?.status === "active" && subscription?.isActive;
  const isExpired = !subscription?.isActive;

  const trialDaysLeft = subscription?.trialEndDate
    ? Math.max(0, Math.ceil((new Date(subscription.trialEndDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-8 pb-20 md:pb-0">
      <header className="mb-8">
        <h1 className="text-3xl font-bold font-display text-foreground" data-testid="text-page-title">Account</h1>
        <p className="text-muted-foreground mt-2">Manage your profile, password, and subscription.</p>
      </header>

      <section className="glass-card rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Profile</h2>
            <p className="text-sm text-muted-foreground">{user?.email}</p>
          </div>
        </div>

        <form onSubmit={handleProfileSave} className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">First Name</label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-background border border-border focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none transition-all text-sm"
                data-testid="input-first-name"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">Last Name</label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-background border border-border focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none transition-all text-sm"
                data-testid="input-last-name"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={updateProfileMutation.isPending}
            className="bg-primary text-primary-foreground px-6 py-2.5 rounded-xl text-sm font-medium hover:opacity-90 transition-all disabled:opacity-50"
            data-testid="button-save-profile"
          >
            {updateProfileMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Changes"}
          </button>
        </form>
      </section>

      <section className="glass-card rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Change Password</h2>
            <p className="text-sm text-muted-foreground">Update your account password.</p>
          </div>
        </div>

        <form onSubmit={handlePasswordChange} className="space-y-4">
          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">Current Password</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-background border border-border focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none transition-all text-sm"
              data-testid="input-current-password"
            />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-background border border-border focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none transition-all text-sm"
                data-testid="input-new-password"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">Confirm Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-background border border-border focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none transition-all text-sm"
                data-testid="input-confirm-password"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={changePasswordMutation.isPending || !currentPassword || !newPassword || !confirmPassword}
            className="bg-primary text-primary-foreground px-6 py-2.5 rounded-xl text-sm font-medium hover:opacity-90 transition-all disabled:opacity-50"
            data-testid="button-change-password"
          >
            {changePasswordMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Update Password"}
          </button>
        </form>
      </section>

      <section className="glass-card rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Subscription</h2>
            <p className="text-sm text-muted-foreground">Manage your GazeGuard plan.</p>
          </div>
        </div>

        {subLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="space-y-6">
            <div className={cn(
              "flex items-center gap-3 p-4 rounded-xl border",
              isExpired ? "bg-destructive/5 border-destructive/20" : "bg-primary/5 border-primary/20"
            )}>
              {isExpired ? (
                <AlertTriangle className="w-5 h-5 text-destructive shrink-0" />
              ) : isPaid ? (
                <Crown className="w-5 h-5 text-primary shrink-0" />
              ) : (
                <Shield className="w-5 h-5 text-primary shrink-0" />
              )}
              <div>
                <p className="font-medium text-sm" data-testid="text-subscription-status">
                  {isTrialActive && `Free Trial - ${trialDaysLeft} day${trialDaysLeft !== 1 ? "s" : ""} remaining`}
                  {isPaid && `${subscription?.plan === "monthly" ? "Monthly" : "Yearly"} Plan - Active`}
                  {isExpired && "Subscription Expired"}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {isTrialActive && "Your trial includes full access to all features."}
                  {isPaid && subscription?.paidUntil && `Renews ${new Date(subscription.paidUntil).toLocaleDateString()}`}
                  {isExpired && "Subscribe to regain access to the AR shield."}
                </p>
              </div>
            </div>

            {(isExpired || isTrialActive) && (
              <div className="grid md:grid-cols-2 gap-4">
                <button
                  onClick={() => activateSubMutation.mutate("monthly")}
                  disabled={activateSubMutation.isPending}
                  className={cn(
                    "relative p-5 rounded-xl border-2 text-left transition-all hover:shadow-lg",
                    "border-border hover:border-primary"
                  )}
                  data-testid="button-plan-monthly"
                >
                  <div className="font-semibold text-lg mb-1">Monthly</div>
                  <div className="text-2xl font-bold text-primary">$1<span className="text-sm font-normal text-muted-foreground">/mo</span></div>
                  <p className="text-xs text-muted-foreground mt-2">Billed monthly. Cancel anytime.</p>
                  {activateSubMutation.isPending && activateSubMutation.variables === "monthly" && (
                    <Loader2 className="absolute top-4 right-4 w-4 h-4 animate-spin" />
                  )}
                </button>

                <button
                  onClick={() => activateSubMutation.mutate("yearly")}
                  disabled={activateSubMutation.isPending}
                  className={cn(
                    "relative p-5 rounded-xl border-2 text-left transition-all hover:shadow-lg",
                    "border-primary bg-primary/5"
                  )}
                  data-testid="button-plan-yearly"
                >
                  <div className="absolute -top-2.5 right-4 bg-primary text-primary-foreground text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
                    Save 17%
                  </div>
                  <div className="font-semibold text-lg mb-1">Yearly</div>
                  <div className="text-2xl font-bold text-primary">$10<span className="text-sm font-normal text-muted-foreground">/yr</span></div>
                  <p className="text-xs text-muted-foreground mt-2">Billed annually. Best value.</p>
                  {activateSubMutation.isPending && activateSubMutation.variables === "yearly" && (
                    <Loader2 className="absolute top-4 right-4 w-4 h-4 animate-spin" />
                  )}
                </button>
              </div>
            )}

            {isPaid && (
              <button
                onClick={() => cancelSubMutation.mutate()}
                disabled={cancelSubMutation.isPending}
                className="text-sm text-destructive hover:text-destructive/80 transition-colors"
                data-testid="button-cancel-subscription"
              >
                {cancelSubMutation.isPending ? "Cancelling..." : "Cancel Subscription"}
              </button>
            )}
          </div>
        )}
      </section>

      <div className="h-4" />
    </div>
  );
}
