import { api } from "@/convex/_generated/api";
import { LogoutDialog } from "@/components/lifelink/LogoutConfirmation";
import { PhotoUpload } from "@/components/lifelink/PhotoUpload";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLogoutConfirmation } from "@/hooks/use-logout-confirmation";
import {
  findDistrict,
  findState,
  INDIA_STATES,
  validateGeographySelection,
} from "@/lib/geography";
import {
  validateFullName,
  validatePhone,
} from "@/lib/memberValidation";
import { cn, friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, CheckCircle2, Loader2, UserRound } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

export default function MemberEditProfilePage() {
  const settings = useQuery(api.members.mySettings);
  const updateProfile = useMutation(api.members.updateMemberProfile);
  const clearAvatar = useMutation(api.profiles.clearAvatar);

  const [profileDraft, setProfileDraft] = useState({
    fullName: "",
    phone: "",
    state: "",
    district: "",
    pincode: "",
  });
  const [draftReady, setDraftReady] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedState = useMemo(() => findState(profileDraft.state), [profileDraft.state]);
  const selectedDistrict = useMemo(
    () => (selectedState ? findDistrict(selectedState, profileDraft.district) : null),
    [selectedState, profileDraft.district],
  );
  const districts = selectedState?.districts ?? [];
  const pincodes = selectedDistrict?.pincodes ?? [];

  if (settings && !draftReady) {
    setProfileDraft({
      fullName: settings.profile?.fullName ?? settings.user.name ?? "",
      phone: settings.profile?.phone ?? settings.user.phone ?? "",
      state: settings.profile?.state ?? "",
      district: settings.profile?.district ?? "",
      pincode: settings.profile?.pincode ?? "",
    });
    setDraftReady(true);
  }

  const resetMessages = () => {
    setError(null);
    setNotice(null);
  };

  const submitProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    resetMessages();
    const nameError = validateFullName(profileDraft.fullName);
    if (nameError) {
      setError(nameError);
      return;
    }
    const phoneError = validatePhone(profileDraft.phone);
    if (phoneError) {
      setError(phoneError);
      return;
    }
    if (
      profileDraft.state ||
      profileDraft.district ||
      profileDraft.pincode ||
      settings?.profile
    ) {
      const geo = validateGeographySelection(
        profileDraft.state,
        profileDraft.district,
        profileDraft.pincode,
      );
      if (!geo.ok) {
        setError(geo.error);
        return;
      }
    }
    setBusy("profile");
    try {
      const result = await updateProfile({
        fullName: profileDraft.fullName,
        phone: profileDraft.phone,
        state: profileDraft.state,
        district: profileDraft.district,
        pincode: profileDraft.pincode,
      });
      setNotice(`Profile updated. Member ID ${result.memberId ?? ""} is unchanged.`);
      toast.success("Profile updated");
    } catch (err) {
      setError(friendlyError(err, "Could not save profile."));
    } finally {
      setBusy(null);
    }
  };

  if (settings === undefined) {
    return (
      <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f3f9fd_45%,#eaf5f9_100%)]">
        <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
          <div className="h-8 w-32 animate-pulse rounded-lg bg-muted" />
          <div className="mt-5 h-44 animate-pulse rounded-3xl bg-muted" />
        </div>
      </main>
    );
  }

  const displayName = settings.user.name ?? "Member";

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f3f9fd_45%,#eaf5f9_100%)]">
      <div className="mx-auto w-full max-w-2xl px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            Edit Profile
          </h1>
          <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5 text-muted-foreground">
            <Link to="/settings">
              <ArrowLeft className="size-3.5" /> Back to settings
            </Link>
          </Button>
        </div>

        <section className="mt-5 rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-6">
          {error && (
            <Alert variant="destructive" role="alert" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {notice && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11.5px] leading-5 text-emerald-900">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-muted/20 p-4">
            <PhotoUpload
              kind="user"
              currentUrl={settings.user.avatarUrl}
              name={displayName}
              label="Change profile photo"
              compact
            />
            {settings.user.avatarUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 text-[11.5px] text-muted-foreground"
                disabled={busy === "avatar"}
                onClick={() => {
                  setBusy("avatar");
                  void clearAvatar({})
                    .then(() => toast.success("Profile photo removed"))
                    .catch((err) => setError(friendlyError(err, "Could not remove photo.")))
                    .finally(() => setBusy(null));
                }}
              >
                Remove photo
              </Button>
            )}
          </div>

          <form className="space-y-4" noValidate onSubmit={(event) => void submitProfile(event)}>
            <div className="space-y-1.5">
              <Label htmlFor="settings-profile-name">Full name</Label>
              <Input
                id="settings-profile-name"
                value={profileDraft.fullName}
                onChange={(event) =>
                  setProfileDraft((current) => ({ ...current, fullName: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="settings-profile-phone">Phone number</Label>
              <Input
                id="settings-profile-phone"
                type="tel"
                inputMode="tel"
                value={profileDraft.phone}
                onChange={(event) =>
                  setProfileDraft((current) => ({ ...current, phone: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Member ID (read-only)</Label>
              <Input value={settings.memberId ?? ""} readOnly disabled className="font-mono" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="settings-profile-state">State</Label>
                <Input
                  id="settings-profile-state"
                  list="settings-state-options"
                  value={profileDraft.state}
                  onChange={(event) =>
                    setProfileDraft((current) => ({
                      ...current,
                      state: event.target.value,
                      district: "",
                      pincode: "",
                    }))
                  }
                  placeholder="Search state or UT"
                />
                <datalist id="settings-state-options">
                  {INDIA_STATES.map((state) => (
                    <option key={state.code} value={state.name} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="settings-profile-district">District</Label>
                <Input
                  id="settings-profile-district"
                  list="settings-district-options"
                  value={profileDraft.district}
                  disabled={!selectedState}
                  onChange={(event) =>
                    setProfileDraft((current) => ({
                      ...current,
                      district: event.target.value,
                      pincode: "",
                    }))
                  }
                  placeholder={selectedState ? "Search district" : "Select state first"}
                />
                <datalist id="settings-district-options">
                  {districts.map((district) => (
                    <option key={district.code} value={district.name} />
                  ))}
                </datalist>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="settings-profile-pin">PIN Code</Label>
              <Input
                id="settings-profile-pin"
                list="settings-pin-options"
                value={profileDraft.pincode}
                disabled={!selectedDistrict}
                onChange={(event) =>
                  setProfileDraft((current) => ({ ...current, pincode: event.target.value }))
                }
                placeholder={selectedDistrict ? "Search PIN code" : "Select district first"}
              />
              <datalist id="settings-pin-options">
                {pincodes.map((pincode) => (
                  <option key={pincode} value={pincode} />
                ))}
              </datalist>
            </div>
            <Button type="submit" className="h-10 gap-2" disabled={busy === "profile"}>
              {busy === "profile" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <UserRound className="size-4" />
              )}
              Save profile
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}
