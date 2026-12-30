import { Link } from "wouter";
import { Eye, Lock, Zap, ArrowRight, Camera } from "lucide-react";
import { motion } from "framer-motion";
import logoImg from "@assets/logo_no_bg.png";

export default function Landing() {
  return (
    <div className="min-h-screen bg-background font-body selection:bg-primary/20">
      {/* Navigation */}
      <nav className="fixed w-full z-50 bg-background/80 backdrop-blur-md border-b border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img src={logoImg} alt="GazeGuard" className="w-9 h-9 object-contain" />
            <span className="text-xl font-bold font-display tracking-tight">GazeGuard</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/auth" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
              Sign In
            </Link>
            <Link href="/auth" className="bg-primary text-primary-foreground px-5 py-2.5 rounded-full text-sm font-semibold hover:opacity-90 transition-all shadow-lg shadow-primary/25 hover:shadow-xl hover:shadow-primary/30">
              Get Started
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-32 pb-20 lg:pt-48 lg:pb-32 px-4 sm:px-6 lg:px-8 overflow-hidden">
        <div className="max-w-7xl mx-auto relative">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <div className="glass-card inline-flex items-center gap-2 px-4 py-2 rounded-full text-secondary-foreground text-sm font-medium mb-8">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                </span>
                Now in Public Beta
              </div>
              <h1 className="text-5xl lg:text-7xl font-bold font-display leading-[1.1] mb-6 text-foreground">
                Your Digital <br/>
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-primary/60">Modesty Shield</span>
              </h1>
              <p className="text-xl text-muted-foreground mb-8 leading-relaxed max-w-lg">
                Respectful AR overlays powered by on-device AI. Experience the world through a lens of digital modesty, preserving privacy in real-time.
              </p>
              <div className="flex flex-col sm:flex-row gap-4">
                <Link href="/auth" className="inline-flex items-center justify-center gap-2 bg-foreground text-background px-8 py-4 rounded-full font-semibold text-lg hover:bg-foreground/90 transition-all">
                  Start Free Trial <ArrowRight className="w-5 h-5" />
                </Link>
                <button
                  onClick={() => document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth" })}
                  className="inline-flex items-center justify-center gap-2 bg-secondary text-secondary-foreground px-8 py-4 rounded-full font-semibold text-lg hover:bg-secondary/80 transition-all"
                  data-testid="button-how-it-works"
                >
                  See How It Works
                </button>
              </div>
            </motion.div>

            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.8, delay: 0.2 }}
              className="relative"
            >
              <div className="absolute -inset-4 bg-gradient-to-r from-primary/20 to-secondary/20 rounded-[2.5rem] blur-2xl opacity-50"></div>
              <div className="relative glass-card rounded-3xl overflow-hidden">
                {/* Mock AR Interface */}
                <div className="aspect-[4/3] bg-neutral-900 relative">
                  <div className="absolute inset-0 flex items-center justify-center">
                    {/* Placeholder for "World View" */}
                    <div className="text-white/20 flex flex-col items-center">
                      <Camera className="w-16 h-16 mb-4 opacity-50" />
                      <p className="font-mono text-sm uppercase tracking-widest">System Active</p>
                    </div>
                  </div>
                  
                  {/* AR Overlays */}
                  <div className="absolute inset-0 p-8 flex flex-col justify-between">
                    <div className="flex justify-between items-start">
                      <div className="bg-black/40 backdrop-blur-md text-white px-4 py-2 rounded-lg border border-white/10 font-mono text-xs">
                        <span className="text-green-400">●</span> LIVE FEED
                      </div>
                      <div className="bg-black/40 backdrop-blur-md text-white px-4 py-2 rounded-lg border border-white/10 font-mono text-xs">
                        98% PRIVACY SCORE
                      </div>
                    </div>
                    
                    <div className="flex justify-center mb-8">
                       <div className="bg-black/60 backdrop-blur-xl border border-white/10 p-1 rounded-2xl flex gap-4">
                          <div className="w-12 h-12 rounded-xl bg-primary/20 flex items-center justify-center border border-primary/50">
                            <img src={logoImg} alt="" className="w-8 h-8 object-contain" />
                          </div>
                          <div className="px-4 flex flex-col justify-center">
                             <div className="text-xs text-white/60 font-medium uppercase tracking-wide">Protection Level</div>
                             <div className="text-white font-bold">Maximum</div>
                          </div>
                       </div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="how-it-works" className="py-24 bg-secondary/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl font-bold font-display mb-4">Privacy by Design</h2>
            <p className="text-muted-foreground text-lg">
              Built with a privacy-first architecture that processes everything locally on your device. No video data ever leaves your phone.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                icon: Lock,
                title: "On-Device Processing",
                desc: "All computer vision runs locally in your browser. We never see your camera feed."
              },
              {
                icon: Eye,
                title: "Smart Detection",
                desc: "Advanced AI identifies individuals in real-time and applies modest overlays automatically."
              },
              {
                icon: Zap,
                title: "Zero Latency",
                desc: "Optimized WebAssembly pipelines ensure smooth, real-time performance without lag."
              }
            ].map((feature, i) => (
              <div key={i} className="glass-card p-8 rounded-2xl hover:shadow-lg transition-shadow duration-300">
                <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center text-primary mb-6">
                  <feature.icon className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold font-display mb-3">{feature.title}</h3>
                <p className="text-muted-foreground leading-relaxed">{feature.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-background border-t border-border py-12 px-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-2">
            <img src={logoImg} alt="GazeGuard" className="w-7 h-7 object-contain" />
            <span className="font-bold font-display">GazeGuard</span>
          </div>
          <p className="text-sm text-muted-foreground">© 2024 GazeGuard Inc. Privacy First.</p>
        </div>
      </footer>
    </div>
  );
}
