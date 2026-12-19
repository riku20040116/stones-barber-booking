"use client";
import * as React from "react";
import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { refreshWebsiteClosures } from "./actions";

/** ホームページの定休日を今すぐ読み直すボタン */
export function RefreshWebsiteButton() {
  const [pending, startTransition] = React.useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      className="h-11 shrink-0"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await refreshWebsiteClosures();
          if (res.ok) toast.success(res.message);
          else toast.error(res.error);
        })
      }
    >
      {pending ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
      今すぐ読み直す
    </Button>
  );
}
