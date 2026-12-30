import { useSubscription } from "@/hooks/use-subscription";
import { AlertCircle, AlertTriangle } from "lucide-react";
import { differenceInDays } from "date-fns";
import { Link } from "wouter";

export function TrialBanner() {
  const { data: subscription, isLoading } = useSubscription();

  if (isLoading || !subscription) return null;
  if (subscription.status === "active" && subscription.isActive) return null;

  const isExpired = !subscription.isActive;
  const daysLeft = subscription.trialEndDate
    ? Math.max(0, differenceInDays(new Date(subscription.trialEndDate), new Date()))
    : 0;

  if (isExpired) {
    return (
      <div className="bg-destructive/10 border-b border-destructive/20 px-4 py-2 flex items-center justify-center gap-2 text-sm font-medium md:rounded-xl md:m-4 md:border md:shadow-sm text-destructive" data-testid="banner-expired">
        <AlertTriangle className="w-4 h-4" />
        <span>Subscription expired</span>
        <Link href="/profile" className="ml-2 px-3 py-1 bg-primary text-primary-foreground text-xs rounded-full hover:bg-primary/90 transition-colors" data-testid="link-upgrade-banner">
          Subscribe
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-primary/10 border-b border-primary/20 px-4 py-2 flex items-center justify-center gap-2 text-sm font-medium md:rounded-xl md:m-4 md:border md:shadow-sm" style={{ color: 'hsl(var(--primary))' }} data-testid="banner-trial">
      <AlertCircle className="w-4 h-4" />
      <span>Trial: {daysLeft} day{daysLeft !== 1 ? "s" : ""} remaining</span>
      <Link href="/profile" className="ml-2 px-3 py-1 bg-primary text-primary-foreground text-xs rounded-full hover:bg-primary/90 transition-colors" data-testid="link-upgrade-banner">
        Upgrade
      </Link>
    </div>
  );
}
