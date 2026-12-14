import type { Metadata } from "next";
import { AlertCircle, KeyRound } from "lucide-react";
import { Wordmark } from "@/components/brand";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { accountsPublicUrl, safeReturnPath } from "@/lib/accounts";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  cancelled: "Sign-in was cancelled.",
  expired: "That sign-in took too long. Please try again.",
  state: "That sign-in link didn't match this browser. Please try again.",
  invalid: "Serika Accounts couldn't confirm that sign-in. Please try again.",
  unverified: "Verify your email on Serika Accounts first: your existing SerikaCloud files are linked by email.",
  banned: "This Serika account can't use SerikaCloud right now.",
  unavailable: "Serika Accounts is unreachable right now. Please try again in a moment.",
  config: "SerikaCloud isn't connected to Serika Accounts yet. Ask the administrator to set its service key.",
};

function DiscordIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-current">
      <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2a12.9 12.9 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.7-3.6-13.7ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-current">
      <path d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.9 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const params = await searchParams;
  const returnTo = safeReturnPath(params.callbackUrl);
  const start = (extra = "") => `/api/auth/accounts/start?returnTo=${encodeURIComponent(returnTo)}${extra}`;
  const error = params.error ? ERRORS[params.error] ?? ERRORS.invalid : null;

  // Already signed in (and still valid on accounts): go on.
  const session = await auth();
  if (session?.user?.id && !params.error) redirect(returnTo);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#050505] px-6 py-10 text-white">
      <div className="mb-8 animate-rise">
        <Wordmark className="text-3xl sm:text-4xl" />
      </div>
      <h1 className="text-center text-4xl font-black uppercase tracking-tighter sm:text-5xl">
        <span className="text-white">Sign </span>
        <span className="text-[#8b5cf6]">in</span>
      </h1>
      <p className="mb-10 mt-2 text-center text-base font-medium text-white/40 sm:text-lg">
        with your Serika account
      </p>

      <div className="w-full max-w-sm space-y-3">
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-[13px] leading-relaxed text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <a
          href={start()}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-black uppercase tracking-widest text-primary-foreground shadow transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Continue with Serika
        </a>

        <div className="grid grid-cols-3 gap-2">
          <a
            href={start("&passkey=1")}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-white/10 bg-secondary text-[13px] font-semibold transition-colors hover:bg-secondary/80"
          >
            <KeyRound className="size-4" /> Passkey
          </a>
          <a
            href={start("&via=discord")}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-white/10 bg-secondary text-[13px] font-semibold transition-colors hover:bg-secondary/80"
          >
            <DiscordIcon /> Discord
          </a>
          <a
            href={start("&via=github")}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-white/10 bg-secondary text-[13px] font-semibold transition-colors hover:bg-secondary/80"
          >
            <GitHubIcon /> GitHub
          </a>
        </div>

        <p className="pt-4 text-center text-[13px] leading-relaxed text-white/40">
          One account for every Serika app. New here?{" "}
          <a href={`${accountsPublicUrl()}/register`} className="font-semibold text-violet hover:text-white">
            Create a Serika account
          </a>
          .
        </p>
      </div>

      <p className="mt-12 text-center text-xs text-white/25">
        Cloud · Docs · Mail · Present
      </p>
    </div>
  );
}
