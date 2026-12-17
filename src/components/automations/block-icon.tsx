import {
  AlarmClock, AudioLines, Ban, Bell, Bot, Brain, Cake, CalendarCheck, CalendarClock, CalendarDays, CalendarPlus, CircleDollarSign, CircleStop, Clock,
  CreditCard, FileInput, FileText, Flag, GitBranch, Hand, Hourglass, Inbox, Kanban, ListChecks, ListPlus, ListTodo, Mail, MailPlus, MessageSquare,
  MessageSquarePlus, MessageSquareText, MousePointerClick, NotebookPen, PhoneCall, PhoneMissed, PhoneOff, PhoneOutgoing, Search, ShieldCheck, Shuffle,
  Sparkles, Split, SquareCheck, Sun, Tag, Timer, UserCheck, UserPen, UserPlus, UserRoundCheck, Variable, Video, Voicemail, Webhook, Workflow,
  BadgeInfo, BookUser, CircleDot, ClipboardList, Contact, Headset, Keyboard, ListOrdered, PhoneForwarded, PhoneIncoming, RotateCcw, Route, Volume2, Zap,
  type LucideIcon,
} from "lucide-react";
import { BLOCKS, type BlockType, type Channel } from "@/lib/automations/blocks";
import { cn } from "@/lib/utils";

// Lucide components for the icon names in the automation blocks, and a tint
// per channel so email, text and voice steps are easy to tell apart.

const ICONS: Record<string, LucideIcon> = {
  hand: Hand, "user-plus": UserPlus, tag: Tag, "list-checks": ListChecks, kanban: Kanban, hourglass: Hourglass, "calendar-check": CalendarCheck,
  "alarm-clock": AlarmClock, "phone-missed": PhoneMissed, "phone-off": PhoneOff, voicemail: Voicemail, bot: Bot, "message-square": MessageSquare,
  inbox: Inbox, "mouse-pointer-click": MousePointerClick, "audio-lines": AudioLines, video: Video, "file-input": FileInput, webhook: Webhook,
  "calendar-clock": CalendarClock, cake: Cake, "list-plus": ListPlus, "user-check": UserCheck, "credit-card": CreditCard, clock: Clock, timer: Timer,
  split: Split, shuffle: Shuffle, sun: Sun, flag: Flag, "git-branch": GitBranch, "circle-stop": CircleStop, mail: Mail, "mail-plus": MailPlus,
  "message-square-text": MessageSquareText, "message-square-plus": MessageSquarePlus, "phone-outgoing": PhoneOutgoing, "phone-call": PhoneCall,
  workflow: Workflow, "user-pen": UserPen, "circle-dollar-sign": CircleDollarSign, "user-round-check": UserRoundCheck, "notebook-pen": NotebookPen,
  "square-check": SquareCheck, "list-todo": ListTodo, ban: Ban, "calendar-plus": CalendarPlus, "calendar-days": CalendarDays, sparkles: Sparkles,
  brain: Brain, "file-text": FileText, bell: Bell, "shield-check": ShieldCheck, variable: Variable, search: Search,
  // Phone call blocks (Call Tree's icon names).
  "phone-incoming": PhoneIncoming, "volume-2": Volume2, keyboard: Keyboard, "phone-forwarded": PhoneForwarded, headset: Headset, "list-ordered": ListOrdered,
  "circle-dot": CircleDot, contact: Contact, "book-user": BookUser, "clipboard-list": ClipboardList, route: Route, "badge-info": BadgeInfo, "rotate-ccw": RotateCcw, zap: Zap,
};

export const TINT: Record<Channel, string> = {
  trigger: "bg-foreground text-background",
  logic: "bg-muted text-foreground",
  email: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  sms: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  voice: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  call: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  crm: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  calendar: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  ai: "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300",
  team: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
  data: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
};

export function BlockIcon({ type, className }: { type: BlockType; className?: string }) {
  const Icon = ICONS[BLOCKS[type].icon] ?? Workflow;
  return <Icon className={className} />;
}

/** The icon in its channel's tinted square. */
export function BlockBadge({ type, size = "md" }: { type: BlockType; size?: "sm" | "md" }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center", size === "sm" ? "size-7 rounded-md" : "size-9 rounded-lg", TINT[BLOCKS[type].channel])}>
      <BlockIcon type={type} className={size === "sm" ? "size-3.5" : "size-4"} />
    </span>
  );
}
