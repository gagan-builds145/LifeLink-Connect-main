import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  LOGOUT_CANCEL_LABEL,
  LOGOUT_CONFIRM_LABEL,
  LOGOUT_CONFIRMATION_MESSAGE,
} from "@/lib/logout";
import { Loader2 } from "lucide-react";


export function LogoutDialog({
  open,
  onOpenChange,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent aria-busy={pending}>
        <AlertDialogHeader>
          <AlertDialogTitle>Log out of LifeLink?</AlertDialogTitle>
          <AlertDialogDescription>{LOGOUT_CONFIRMATION_MESSAGE}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{LOGOUT_CANCEL_LABEL}</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={(event) => {
              // Keep the dialog mounted until signOut resolves. This also
              // prevents Radix's default close from racing a failed signout.
              event.preventDefault();
              onConfirm();
            }}
          >
            {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            {LOGOUT_CONFIRM_LABEL}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
