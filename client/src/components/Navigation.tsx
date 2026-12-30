import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { Settings, LogOut, Camera, User } from "lucide-react";
import { cn } from "@/lib/utils";
import logoImg from "@assets/logo_no_bg.png";

export function Navigation() {
  const [location, setLocation] = useLocation();
  const { user, logoutAsync } = useAuth();

  if (!user) return null;

  const handleLogout = async () => {
    await logoutAsync();
    setLocation("/");
  };

  const navItems = [
    { href: "/app", icon: Camera, label: "AR View" },
    { href: "/settings", icon: Settings, label: "Settings" },
    { href: "/profile", icon: User, label: "Account" },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-lg border-t border-border md:relative md:border-t-0 md:border-r md:w-64 md:h-screen md:flex md:flex-col md:p-6">
      <div className="hidden md:flex items-center gap-3 mb-10 px-2">
        <img src={logoImg} alt="GazeGuard" className="w-10 h-10 object-contain" />
        <div>
          <h1 className="font-display font-bold text-xl leading-none">GazeGuard</h1>
          <p className="text-xs text-muted-foreground mt-1">Privacy Assistant</p>
        </div>
      </div>

      <div className="flex justify-around md:flex-col md:justify-start md:gap-2 p-2 md:p-0">
        {navItems.map((item) => {
          const isActive = location === item.href;
          return (
            <Link key={item.href} href={item.href} className={cn(
              "flex flex-col md:flex-row items-center md:gap-3 p-2 md:px-4 md:py-3 rounded-xl transition-all duration-200",
              isActive 
                ? "text-primary bg-primary/10 font-medium" 
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
            )}>
              <item.icon className="w-6 h-6 md:w-5 md:h-5" />
              <span className="text-[10px] md:text-sm mt-1 md:mt-0">{item.label}</span>
            </Link>
          );
        })}

        <button
          onClick={handleLogout}
          className="md:hidden flex flex-col items-center gap-1 p-2 rounded-xl text-destructive hover:bg-destructive/10 transition-colors"
          data-testid="button-logout-mobile"
          aria-label="Sign out"
        >
          <LogOut className="w-6 h-6" />
          <span className="text-[10px]">Sign Out</span>
        </button>

        <div className="hidden md:block mt-auto border-t border-border pt-4">
          <div className="flex items-center gap-3 px-2 py-3 mb-2">
            <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center overflow-hidden">
               {user.profileImageUrl ? (
                 <img src={user.profileImageUrl} alt="Profile" className="w-full h-full object-cover" />
               ) : (
                 <User className="w-4 h-4 text-secondary-foreground" />
               )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{user.firstName || 'User'}</p>
              <p className="text-xs text-muted-foreground truncate">{user.email}</p>
            </div>
          </div>
          <button 
             onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 text-sm text-destructive hover:bg-destructive/10 rounded-xl transition-colors"
            data-testid="button-logout"
          >
            <LogOut className="w-5 h-5" />
            Sign Out
          </button>
        </div>
      </div>
    </nav>
  );
}
