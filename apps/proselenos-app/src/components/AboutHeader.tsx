import type { ReactNode } from 'react';
import { RELEASE_HASH } from '@/generated/release';

interface PreferenceProps {
  checked: boolean;
  onChange: (hide: boolean) => void;
}

function StartupCheckbox({ checked, onChange }: PreferenceProps) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[13px]">
      <input
        type="checkbox"
        className="h-4 w-4 shrink-0 cursor-pointer"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      Don&apos;t show me this again
    </label>
  );
}

export function Release() {
  return <span className="whitespace-nowrap text-xs font-normal opacity-75">Release: {RELEASE_HASH}</span>;
}

export function AboutFooter(props: PreferenceProps) {
  return (
    <div className="mt-5 flex flex-col items-center gap-3">
      <StartupCheckbox {...props} />
      <Release />
    </div>
  );
}

export function AboutTitle({ title }: { title: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 sm:flex-initial">
      <h2 className="m-0 text-2xl font-semibold">{title}</h2>
      <Release />
    </div>
  );
}

interface AboutHeaderProps extends PreferenceProps {
  title: string;
  children: ReactNode;
}

export default function AboutHeader({ title, children, ...preference }: AboutHeaderProps) {
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <AboutTitle title={title} />
      <div className="order-last w-full sm:order-none sm:w-auto">
        <StartupCheckbox {...preference} />
      </div>
      {children}
    </div>
  );
}
