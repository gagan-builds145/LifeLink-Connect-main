import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { Link } from "react-router";
import {
  AmbulanceIcon,
  CalendarIcon,
  BloodDropIcon,
  TestTubeIcon,
  ReceiptIcon,
  MedicalReportIcon,
  DonationHeartIcon,
  PrescriptionIcon,
} from "@/components/lifelink/MemberDashboard3DIcons";
import React from "react";

function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{title}</h2>
      {subtitle && <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

function StepCard({ number, title, description, illustration }: { number: number; title: string; description: string; illustration: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-sky-100 bg-white/80 p-5 text-center shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:p-6">
      <div className="flex size-10 items-center justify-center rounded-full bg-primary text-[15px] font-extrabold text-primary-foreground shadow-md">
        {number}
      </div>
      <div className="size-20 sm:size-24">{illustration}</div>
      <h3 className="font-display text-[14px] font-bold text-slate-900">{title}</h3>
      <p className="text-[11.5px] leading-5 text-muted-foreground">{description}</p>
    </div>
  );
}

function FeatureCard({ title, description, icon, color }: { title: string; description: string; icon: React.ReactNode; color: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-sky-100 bg-white/80 p-5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:p-6">
      <div className="flex items-center gap-3">
        <div className={`size-16 shrink-0 ${color}`}>{icon}</div>
        <h3 className="font-display text-[15px] font-bold text-slate-900">{title}</h3>
      </div>
      <p className="text-[12px] leading-5 text-muted-foreground">{description}</p>
    </div>
  );
}

// ─── Custom SVG Illustrations ────────────────────────────────────────────────

function MemberRegistrationIllustration() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="regPhone" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <linearGradient id="regPerson" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      {/* Phone */}
      <rect x="7" y="2" width="10" height="18" rx="2" fill="url(#regPhone)" />
      <rect x="8" y="4" width="8" height="12" rx="1" fill="#ffffff" />
      <circle cx="12" cy="18" r="0.8" fill="#ffffff" opacity="0.6" />
      {/* Person icon on screen */}
      <circle cx="12" cy="7" r="2" fill="url(#regPerson)" />
      <path d="M9 12 Q 12 15, 15 12" stroke="url(#regPerson)" strokeWidth="1" fill="none" strokeLinecap="round" />
      {/* Form lines */}
      <rect x="9" y="10" width="6" height="0.8" rx="0.4" fill="#cbd5e1" />
      <rect x="9" y="11.5" width="4" height="0.8" rx="0.4" fill="#cbd5e1" />
      <rect x="9" y="13" width="5" height="0.8" rx="0.4" fill="#cbd5e1" />
      {/* Checkmark */}
      <circle cx="16" cy="5" r="2" fill="#22c55e" />
      <path d="M15 5 L15.6 5.6 L16.8 4.4" stroke="#ffffff" strokeWidth="0.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DashboardIllustration() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="dashBg" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f0f9ff" />
          <stop offset="100%" stopColor="#e0f2fe" />
        </linearGradient>
        <linearGradient id="dashCard" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f1f5f9" />
        </linearGradient>
      </defs>
      {/* Screen */}
      <rect x="2" y="3" width="20" height="16" rx="2" fill="url(#dashBg)" stroke="#0284c7" strokeWidth="0.5" />
      {/* Header bar */}
      <rect x="2" y="3" width="20" height="3" rx="2" fill="#0284c7" />
      <rect x="2" y="4.5" width="20" height="1.5" fill="#0284c7" />
      {/* Mini cards */}
      <rect x="3" y="7" width="8" height="5" rx="1" fill="url(#dashCard)" />
      <rect x="13" y="7" width="8" height="5" rx="1" fill="url(#dashCard)" />
      <rect x="3" y="13" width="8" height="5" rx="1" fill="url(#dashCard)" />
      <rect x="13" y="13" width="8" height="5" rx="1" fill="url(#dashCard)" />
      {/* Mini icons on cards */}
      <circle cx="7" cy="9.5" r="1.2" fill="#14b8a6" opacity="0.6" />
      <circle cx="17" cy="9.5" r="1.2" fill="#0ea5e9" opacity="0.6" />
      <circle cx="7" cy="15.5" r="1.2" fill="#f43f5e" opacity="0.6" />
      <circle cx="17" cy="15.5" r="1.2" fill="#f59e0b" opacity="0.6" />
      {/* Stand */}
      <rect x="9" y="19" width="6" height="1" rx="0.5" fill="#94a3b8" />
      <rect x="11" y="20" width="2" height="1" rx="0.5" fill="#94a3b8" />
    </svg>
  );
}

function ServicesIllustration() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="svcConn" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#14b8a6" />
        </linearGradient>
      </defs>
      {/* Central member node */}
      <circle cx="12" cy="12" r="3" fill="#0284c7" />
      <circle cx="12" cy="12" r="1.5" fill="#ffffff" />
      {/* Connection lines to services */}
      <line x1="12" y1="9" x2="5" y2="4" stroke="url(#svcConn)" strokeWidth="0.6" strokeDasharray="2 1" />
      <line x1="12" y1="9" x2="19" y2="4" stroke="url(#svcConn)" strokeWidth="0.6" strokeDasharray="2 1" />
      <line x1="9" y1="12" x2="4" y2="12" stroke="url(#svcConn)" strokeWidth="0.6" strokeDasharray="2 1" />
      <line x1="15" y1="12" x2="20" y2="12" stroke="url(#svcConn)" strokeWidth="0.6" strokeDasharray="2 1" />
      <line x1="12" y1="15" x2="5" y2="20" stroke="url(#svcConn)" strokeWidth="0.6" strokeDasharray="2 1" />
      <line x1="12" y1="15" x2="19" y2="20" stroke="url(#svcConn)" strokeWidth="0.6" strokeDasharray="2 1" />
      {/* Service nodes */}
      <circle cx="5" cy="4" r="2" fill="#14b8a6" />
      <circle cx="19" cy="4" r="2" fill="#f43f5e" />
      <circle cx="4" cy="12" r="2" fill="#f59e0b" />
      <circle cx="20" cy="12" r="2" fill="#8b5cf6" />
      <circle cx="5" cy="20" r="2" fill="#0ea5e9" />
      <circle cx="19" cy="20" r="2" fill="#22c55e" />
    </svg>
  );
}

function MedicalRecordsIllustration() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="recDoc" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f1f5f9" />
        </linearGradient>
      </defs>
      {/* Stack of documents */}
      <rect x="6" y="3" width="12" height="16" rx="1.5" fill="#e2e8f0" />
      <rect x="5" y="4" width="12" height="16" rx="1.5" fill="#cbd5e1" />
      <rect x="4" y="5" width="12" height="16" rx="1.5" fill="url(#recDoc)" stroke="#0284c7" strokeWidth="0.4" />
      {/* Lines on front doc */}
      <line x1="6" y1="8" x2="14" y2="8" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="6" y1="10" x2="14" y2="10" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="6" y1="12" x2="12" y2="12" stroke="#cbd5e1" strokeWidth="0.5" />
      {/* Medical cross */}
      <rect x="9" y="14" width="4" height="1.2" rx="0.3" fill="#dc2626" />
      <rect x="10.4" y="12.6" width="1.2" height="4" rx="0.3" fill="#dc2626" />
      {/* Checkmark badge */}
      <circle cx="15" cy="6" r="2" fill="#22c55e" />
      <path d="M14 6 L14.6 6.6 L15.8 5.4" stroke="#ffffff" strokeWidth="0.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ProfileIllustration() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="profCard" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f1f5f9" />
        </linearGradient>
        <linearGradient id="profAvatar" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      {/* ID Card */}
      <rect x="3" y="4" width="18" height="13" rx="2" fill="url(#profCard)" stroke="#0284c7" strokeWidth="0.5" />
      {/* Avatar circle */}
      <circle cx="8" cy="9" r="2.5" fill="url(#profAvatar)" />
      <circle cx="8" cy="8.5" r="1" fill="#ffffff" opacity="0.6" />
      {/* Text lines */}
      <rect x="12" y="6.5" width="7" height="1" rx="0.5" fill="#0284c7" />
      <rect x="12" y="8.5" width="5" height="0.8" rx="0.4" fill="#94a3b8" />
      <rect x="12" y="10" width="6" height="0.8" rx="0.4" fill="#94a3b8" />
      <rect x="12" y="11.5" width="4" height="0.8" rx="0.4" fill="#94a3b8" />
      {/* ID badge */}
      <rect x="5" y="14" width="14" height="2" rx="1" fill="#0284c7" opacity="0.15" />
      <text x="12" y="15.3" fontSize="1.5" fontWeight="bold" fill="#0284c7" textAnchor="middle" fontFamily="monospace">MEMBER-ID</text>
      {/* Corner decoration */}
      <circle cx="19" cy="5.5" r="1" fill="#14b8a6" />
    </svg>
  );
}

function GuardianIllustration() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="guardPerson1" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <linearGradient id="guardPerson2" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f472b6" />
          <stop offset="100%" stopColor="#db2777" />
        </linearGradient>
      </defs>
      {/* Connection line */}
      <line x1="7" y1="12" x2="17" y2="12" stroke="#14b8a6" strokeWidth="0.8" strokeDasharray="2 1" />
      <circle cx="12" cy="12" r="1" fill="#14b8a6" />
      {/* Person 1 (Member) */}
      <circle cx="7" cy="8" r="2.5" fill="url(#guardPerson1)" />
      <path d="M4 16 Q 7 13, 10 16" fill="url(#guardPerson1)" />
      {/* Person 2 (Guardian) */}
      <circle cx="17" cy="8" r="2.5" fill="url(#guardPerson2)" />
      <path d="M14 16 Q 17 13, 20 16" fill="url(#guardPerson2)" />
      {/* Shield icon between */}
      <path d="M12 9 L13.5 10 L13.5 12.5 L12 13.5 L10.5 12.5 L10.5 10 Z" fill="#22c55e" />
      <path d="M11.5 11.5 L12 12 L12.8 10.8" stroke="#ffffff" strokeWidth="0.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MemberIdIllustration() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="idCard" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <linearGradient id="idChip" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      {/* Card */}
      <rect x="2" y="5" width="20" height="13" rx="2" fill="url(#idCard)" />
      <rect x="2" y="5" width="20" height="3" rx="2" fill="rgba(255,255,255,0.2)" />
      <rect x="2" y="6.5" width="20" height="1.5" fill="rgba(255,255,255,0.2)" />
      {/* Chip */}
      <rect x="4" y="9" width="4" height="3" rx="0.5" fill="url(#idChip)" />
      <rect x="4.5" y="9.5" width="3" height="0.5" rx="0.2" fill="rgba(255,255,255,0.4)" />
      <rect x="4.5" y="10.5" width="3" height="0.5" rx="0.2" fill="rgba(255,255,255,0.4)" />
      {/* ID text */}
      <rect x="10" y="9" width="10" height="1" rx="0.5" fill="rgba(255,255,255,0.8)" />
      <rect x="10" y="11" width="7" height="0.8" rx="0.4" fill="rgba(255,255,255,0.5)" />
      <rect x="10" y="12.5" width="8" height="0.8" rx="0.4" fill="rgba(255,255,255,0.5)" />
      {/* Star/decoration */}
      <circle cx="20" cy="7" r="1" fill="#fbbf24" />
    </svg>
  );
}

function EcosystemIllustration() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="ecoConn" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#14b8a6" />
        </linearGradient>
      </defs>
      {/* Central member */}
      <circle cx="12" cy="12" r="2.5" fill="#0284c7" />
      <circle cx="12" cy="12" r="1.2" fill="#ffffff" />
      {/* Hospital */}
      <rect x="1" y="2" width="5" height="5" rx="1" fill="#f43f5e" />
      <rect x="2.5" y="0.5" width="2" height="1.5" rx="0.3" fill="#f43f5e" />
      <rect x="2" y="3.5" width="1" height="1.5" fill="#ffffff" opacity="0.6" />
      <rect x="4" y="3.5" width="1" height="1.5" fill="#ffffff" opacity="0.6" />
      {/* Doctor */}
      <circle cx="20" cy="4" r="2" fill="#8b5cf6" />
      <rect x="19" y="6" width="2" height="3" rx="0.5" fill="#8b5cf6" />
      {/* Nurse */}
      <circle cx="21" cy="12" r="2" fill="#f59e0b" />
      <rect x="20" y="14" width="2" height="3" rx="0.5" fill="#f59e0b" />
      {/* Ambulance */}
      <rect x="1" y="18" width="6" height="3" rx="1" fill="#14b8a6" />
      <circle cx="2.5" cy="21" r="0.8" fill="#1e293b" />
      <circle cx="5.5" cy="21" r="0.8" fill="#1e293b" />
      {/* Lab */}
      <rect x="18" y="18" width="4" height="4" rx="1" fill="#22c55e" />
      <rect x="19" y="19" width="0.8" height="2" rx="0.3" fill="#ffffff" opacity="0.6" />
      <rect x="20.5" y="19" width="0.8" height="2" rx="0.3" fill="#ffffff" opacity="0.6" />
      {/* Connection lines */}
      <line x1="6" y1="4.5" x2="9.5" y2="10" stroke="url(#ecoConn)" strokeWidth="0.5" strokeDasharray="2 1" />
      <line x1="18" y1="5" x2="14.5" y2="10" stroke="url(#ecoConn)" strokeWidth="0.5" strokeDasharray="2 1" />
      <line x1="19" y1="12" x2="14.5" y2="12" stroke="url(#ecoConn)" strokeWidth="0.5" strokeDasharray="2 1" />
      <line x1="7" y1="19.5" x2="9.5" y2="14" stroke="url(#ecoConn)" strokeWidth="0.5" strokeDasharray="2 1" />
      <line x1="18" y1="20" x2="14.5" y2="14" stroke="url(#ecoConn)" strokeWidth="0.5" strokeDasharray="2 1" />
    </svg>
  );
}

function PrivacyIllustration() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="privShield" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#22c55e" />
          <stop offset="100%" stopColor="#16a34a" />
        </linearGradient>
      </defs>
      {/* Shield */}
      <path d="M12 2 L20 5 L20 12 C 20 17, 16 21, 12 22 C 8 21, 4 17, 4 12 L4 5 Z" fill="url(#privShield)" />
      <path d="M12 4 L18 6.5 L18 12 C 18 16, 15 19, 12 20 C 9 19, 6 16, 6 12 L6 6.5 Z" fill="rgba(255,255,255,0.2)" />
      {/* Lock */}
      <rect x="9" y="11" width="6" height="5" rx="1" fill="#ffffff" />
      <path d="M10 11 L10 9 C 10 7.5, 11 6.5, 12 6.5 C 13 6.5, 14 7.5, 14 9 L14 11" stroke="#ffffff" strokeWidth="1" fill="none" />
      <circle cx="12" cy="13.5" r="0.8" fill="#16a34a" />
    </svg>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function MemberAboutLifeLinkPage() {
  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f3f9fd_45%,#eaf5f9_100%)]">
      <div className="mx-auto w-full max-w-4xl px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            About LifeLink
          </h1>
          <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5 text-muted-foreground">
            <Link to="/settings">
              <ArrowLeft className="size-3.5" /> Back to settings
            </Link>
          </Button>
        </div>

        {/* ── 1. Introduction ── */}
        <section className="mt-6 rounded-3xl border border-sky-100 bg-white/80 p-6 shadow-[0_2px_12px_rgba(15,23,42,0.05)] sm:p-8">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="size-28 shrink-0 sm:size-32">
              <ServicesIllustration />
            </div>
            <div className="flex-1">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                What is LifeLink?
              </h2>
              <p className="mt-3 text-[13px] leading-6 text-muted-foreground">
                LifeLink is a healthcare platform designed to help members access and organise
                healthcare-related services and information through a unified digital experience.
              </p>
              <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
                The platform helps members manage healthcare activities, access available services,
                and keep their medical information organised in one place. Members can book
                ambulance transport, schedule appointments, reserve blood donation slots, book
                lab tests, and access their medical records — all through a single Member ID.
              </p>
              <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
                LifeLink connects members with verified hospitals and healthcare services,
                making healthcare more accessible and organised.
              </p>
            </div>
          </div>
        </section>

        {/* ── 2. How LifeLink Works ── */}
        <section className="mt-8">
          <SectionTitle title="How LifeLink Works for Members" subtitle="Follow these steps to get started and use LifeLink services." />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StepCard
              number={1}
              title="Member Registration"
              description="Create an account, enter your details, receive a unique Member ID, complete your profile, and upload a profile picture."
              illustration={<MemberRegistrationIllustration />}
            />
            <StepCard
              number={2}
              title="Member Dashboard"
              description="Access your personalised dashboard with Booking and History sections. View announcements and search for services."
              illustration={<DashboardIllustration />}
            />
            <StepCard
              number={3}
              title="Access Healthcare Services"
              description="Book ambulance transport, schedule appointments, reserve blood donation slots, and book lab tests from your dashboard."
              illustration={<ServicesIllustration />}
            />
            <StepCard
              number={4}
              title="Manage Medical Information"
              description="Access your hospital bills, medical reports, blood donation history, and prescriptions from the History section."
              illustration={<MedicalRecordsIllustration />}
            />
            <StepCard
              number={5}
              title="Manage Profile and Settings"
              description="Update your profile, change password or email, manage notifications, and access the About LifeLink guide."
              illustration={<ProfileIllustration />}
            />
          </div>
        </section>

        {/* ── 3. Booking Services ── */}
        <section className="mt-8">
          <SectionTitle title="Booking Services" subtitle="Learn how to use each booking service available on your dashboard." />

          <div className="space-y-4">
            <FeatureCard
              title="Ambulance"
              description="The Ambulance feature allows members to book emergency transport. Access it from the Booking section on your dashboard. You will need to provide the required booking information and submit your request. After submission, you can view the resulting booking information where supported by the system."
              icon={<AmbulanceIcon className="size-full" />}
              color=""
            />
            <FeatureCard
              title="Appointment"
              description="The Appointment feature allows members to book hospital visits. Access it from the Booking section on your dashboard. You can select available appointment information and submit an appointment request. You can check your appointment information after submission."
              icon={<CalendarIcon className="size-full" />}
              color=""
            />
            <FeatureCard
              title="Blood Donation"
              description="The Blood Donation feature allows members to reserve a donation slot at a blood donation camp. Access it from the Booking section on your dashboard. Provide the required information, select an available donation slot where supported, and view your donation information."
              icon={<BloodDropIcon className="size-full" />}
              color=""
            />
            <FeatureCard
              title="Lab Test"
              description="The Lab Test feature allows members to book home sample collection for laboratory tests. Access it from the Booking section on your dashboard. Provide the required information, submit a test booking request, and access available test-related information."
              icon={<TestTubeIcon className="size-full" />}
              color=""
            />
          </div>
        </section>

        {/* ── 4. History / Medical Records ── */}
        <section className="mt-8">
          <SectionTitle title="History — Understanding Medical Records" subtitle="Access your medical documents and history from the History section." />

          <div className="space-y-4">
            <FeatureCard
              title="Bills"
              description="Access your available hospital bills and payment-related documents. View billing information and payment status for hospital services you have received."
              icon={<ReceiptIcon className="size-full" />}
              color=""
            />
            <FeatureCard
              title="Reports"
              description="Access your available hospital reports and medical documents. View medical reports, test results, and other clinical documents shared with you."
              icon={<MedicalReportIcon className="size-full" />}
              color=""
            />
            <FeatureCard
              title="History (Blood Donations)"
              description="View your available blood donation history. See records of your past blood donations and related information."
              icon={<DonationHeartIcon className="size-full" />}
              color=""
            />
            <FeatureCard
              title="Prescriptions"
              description="Access your available prescriptions. View medicines and medical advice prescribed to you by healthcare professionals."
              icon={<PrescriptionIcon className="size-full" />}
              color=""
            />
          </div>
        </section>

        {/* ── 5. Member Profile and Settings ── */}
        <section className="mt-8 rounded-3xl border border-sky-100 bg-white/80 p-6 shadow-[0_2px_12px_rgba(15,23,42,0.05)] sm:p-8">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="size-24 shrink-0 sm:size-28">
              <ProfileIllustration />
            </div>
            <div className="flex-1">
              <SectionTitle title="Member Profile and Settings" />
              <div className="space-y-3 text-[12.5px] leading-5 text-muted-foreground">
                <p>
                  Your Member Profile contains your personal information, including your name,
                  profile picture, and a unique Member ID. You can manage your profile from
                  the Settings section.
                </p>
                <p>
                  <strong className="text-foreground">Member ID:</strong> Every member receives a
                  unique Member ID during registration. This ID identifies you across the LifeLink
                  platform and is used by supported features.
                </p>
                <p>
                  <strong className="text-foreground">Guardian Role:</strong> Members may have a
                  Guardian Role displayed in their profile. Additional roles can appear when
                  created using the supported Member ID process.
                </p>
                <p>
                  <strong className="text-foreground">Account Settings:</strong> From Settings, you
                  can change your password, update your email, manage notification preferences,
                  and access help and support.
                </p>
                <p>
                  <strong className="text-foreground">Profile Picture:</strong> You can upload a
                  profile picture during registration or update it later from your profile settings.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── 6. Guardian Role ── */}
        <section className="mt-8 rounded-3xl border border-sky-100 bg-white/80 p-6 shadow-[0_2px_12px_rgba(15,23,42,0.05)] sm:p-8">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="size-24 shrink-0 sm:size-28">
              <GuardianIllustration />
            </div>
            <div className="flex-1">
              <SectionTitle title="Guardian Role" />
              <div className="space-y-3 text-[12.5px] leading-5 text-muted-foreground">
                <p>
                  The Guardian Role is available to members who are registered as guardians
                  within the LifeLink system. It allows a member to act on behalf of another
                  person they are responsible for.
                </p>
                <p>
                  The default Guardian Role is displayed in your profile when you are registered
                  as a guardian. Additional roles can appear when created using the supported
                  Member ID process.
                </p>
                <p>
                  Role switching allows you to move between your available roles. The
                  functionality to switch roles is available in the Settings section where
                  multiple roles are present.
                </p>
                <p>
                  The Guardian Role connects members to healthcare services on behalf of
                  those they support, while maintaining proper access controls.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── 7. Member ID ── */}
        <section className="mt-8 rounded-3xl border border-sky-100 bg-white/80 p-6 shadow-[0_2px_12px_rgba(15,23,42,0.05)] sm:p-8">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="size-24 shrink-0 sm:size-28">
              <MemberIdIllustration />
            </div>
            <div className="flex-1">
              <SectionTitle title="Member ID" />
              <div className="space-y-3 text-[12.5px] leading-5 text-muted-foreground">
                <p>
                  <strong className="text-foreground">What is a Member ID?</strong> A Member ID is
                  a unique identifier assigned to every registered member. It follows the format
                  STATE-DISTRICT-XXXXX and is generated during registration.
                </p>
                <p>
                  <strong className="text-foreground">Why do you need it?</strong> Your Member ID
                  identifies you across the LifeLink platform. It is used by supported features
                  to link your account to services, bookings, and medical records.
                </p>
                <p>
                  <strong className="text-foreground">Where to find it:</strong> Your Member ID is
                  displayed in your Member Settings page, along with your profile information.
                </p>
                <p>
                  <strong className="text-foreground">How to use it:</strong> Share your Member ID
                  when a feature requires it. For example, when a hospital needs to look up
                  your records, or when connecting family members through LifeLink.
                </p>
                <p>
                  <strong className="text-foreground">Security:</strong> Share your Member ID only
                  when required by a supported feature. Do not share it publicly or with
                  unauthorised individuals.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── 8. Healthcare Ecosystem ── */}
        <section className="mt-8 rounded-3xl border border-sky-100 bg-white/80 p-6 shadow-[0_2px_12px_rgba(15,23,42,0.05)] sm:p-8">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="size-28 shrink-0 sm:size-32">
              <EcosystemIllustration />
            </div>
            <div className="flex-1">
              <SectionTitle title="How the LifeLink Healthcare Ecosystem Connects" />
              <div className="space-y-3 text-[12.5px] leading-5 text-muted-foreground">
                <p>
                  LifeLink connects members with healthcare services through a network of
                  verified organisations and professionals.
                </p>
                <p>
                  <strong className="text-foreground">Available interactions include:</strong>
                </p>
                <ul className="ml-4 list-disc space-y-1.5">
                  <li>Members can book ambulance transport through the shared dispatch system.</li>
                  <li>Members can schedule appointments with hospitals that participate in LifeLink.</li>
                  <li>Members can reserve blood donation slots at participating donation camps.</li>
                  <li>Members can book home lab test sample collection.</li>
                  <li>Members can access their hospital bills, reports, donation history, and prescriptions.</li>
                  <li>Members can connect family members by Member ID to share bills and reports.</li>
                </ul>
                <p>
                  <strong className="text-foreground">Important:</strong> Not all hospitals, doctors,
                  or services are automatically connected. Availability depends on hospital
                  participation and backend integration. Some features may require specific
                  hospital enrollment or configuration.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── 9. Privacy and Account Safety ── */}
        <section className="mt-8 rounded-3xl border border-sky-100 bg-white/80 p-6 shadow-[0_2px_12px_rgba(15,23,42,0.05)] sm:p-8">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="size-24 shrink-0 sm:size-28">
              <PrivacyIllustration />
            </div>
            <div className="flex-1">
              <SectionTitle title="Privacy and Account Safety" />
              <div className="space-y-3 text-[12.5px] leading-5 text-muted-foreground">
                <p>
                  <strong className="text-foreground">Protect your login credentials.</strong>{" "}
                  Keep your password secure and do not share it with anyone. Use a strong,
                  unique password for your LifeLink account.
                </p>
                <p>
                  <strong className="text-foreground">Share your Member ID only when required.</strong>{" "}
                  Your Member ID should be shared only with authorised healthcare providers
                  or when a specific feature requires it.
                </p>
                <p>
                  <strong className="text-foreground">Handle personal medical information carefully.</strong>{" "}
                  Your medical records, bills, and prescriptions are private. Access them only
                  through your secure LifeLink account.
                </p>
                <p>
                  <strong className="text-foreground">Verify information before submitting.</strong>{" "}
                  Always check the details you enter when booking services or updating your
                  profile to ensure accuracy.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── 10. FAQs ── */}
        <section className="mt-8">
          <SectionTitle title="Frequently Asked Questions" subtitle="Find answers to common questions about LifeLink." />
          <Accordion type="single" collapsible className="rounded-2xl border border-sky-100 bg-white/80 px-5 shadow-[0_2px_12px_rgba(15,23,42,0.05)] sm:px-6">
            <AccordionItem value="q1">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                What is LifeLink?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                LifeLink is a healthcare platform that helps members access and organise
                healthcare-related services and information through a unified digital experience.
                Members can book ambulance transport, schedule appointments, reserve blood
                donation slots, book lab tests, and access their medical records using a single
                Member ID.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q2">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                How do I register?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                You can register by creating an account through the LifeLink sign-up process.
                Enter your required details, verify your information, and receive a unique
                Member ID. Complete your profile and upload a profile picture where required.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q3">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                Where can I find my Member ID?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                Your Member ID is displayed in the Member Settings page, along with your
                profile information. It follows the format STATE-DISTRICT-XXXXX.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q4">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                How do I book an ambulance?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                Go to the Booking section on your Member Dashboard and select Ambulance.
                Provide the required booking information and submit your request. You can
                view the resulting booking information where supported by the system.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q5">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                How do I book an appointment?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                Go to the Booking section on your Member Dashboard and select Appointment.
                Select available appointment information and submit your request. You can
                check your appointment information after submission.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q6">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                How do I book a blood donation slot?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                Go to the Booking section on your Member Dashboard and select Blood Donation.
                Provide the required information, select an available donation slot where
                supported, and submit your request. You can view your donation information
                after submission.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q7">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                How do I book a lab test?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                Go to the Booking section on your Member Dashboard and select Lab Test.
                Provide the required information and submit a test booking request. You can
                access available test-related information after submission.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q8">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                Where can I find my hospital bills?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                Go to the History section on your Member Dashboard and select Bills. You can
                view your available hospital bills and payment-related documents there.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q9">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                Where can I access my reports?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                Go to the History section on your Member Dashboard and select Reports. You
                can access your available hospital reports and medical documents there.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q10">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                Where can I view my prescriptions?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                Go to the History section on your Member Dashboard and select Prescriptions.
                You can view your available prescriptions, medicines, and medical advice there.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q11">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                What is the Guardian Role?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                The Guardian Role is available to members registered as guardians. It allows
                a member to act on behalf of another person they are responsible for. The
                default role is displayed in your profile, and additional roles can appear
                when created using the supported Member ID process.
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="q12">
              <AccordionTrigger className="text-[13px] font-semibold text-slate-900">
                How do I manage my profile?
              </AccordionTrigger>
              <AccordionContent className="text-[12.5px] leading-5 text-muted-foreground">
                Go to Settings from your Member Dashboard. From there, you can edit your
                profile, change your password, update your email, manage notifications,
                and access the About LifeLink guide.
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </section>

        {/* ── Footer ── */}
        <div className="mt-8 text-center">
          <p className="text-[11px] text-muted-foreground">
            LifeLink — Connecting members with healthcare services.
          </p>
        </div>
      </div>
    </main>
  );
}