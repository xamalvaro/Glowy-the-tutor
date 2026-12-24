"use client";

import { useEffect, useRef } from "react";
import { hushMusic } from "@/stage/music";
import "@/app/endings.css";

/**
 * The always-visible "Need help now?" button and the crisis lines it opens.
 * On the lesson screen, `onOpen` and `onClose` pause and resume the show.
 */
export function HelpButton({
  forward = false,
  pausedNote = false,
  onOpen,
  onClose,
}: {
  forward?: boolean;
  /** Show "Glowy is paused while this is open" at the top of the dialog. */
  pausedNote?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    return () => {
      el?.close();
      hushMusic(false);
    };
  }, []);
  return (
    <>
      <button
        type="button"
        className={forward ? "helpbtn forward" : "helpbtn"}
        onClick={() => {
          dialog.current?.showModal();
          hushMusic(true);
          onOpen?.();
        }}
      >
        Need help now?
      </button>
      <dialog
        ref={dialog}
        className="helpdlg"
        aria-labelledby="help-title"
        onClose={() => {
          hushMusic(false);
          onClose?.();
        }}
      >
        {pausedNote && (
          <p className="paused-note" role="status">
            Glowy is paused while this is open.
          </p>
        )}
        <h2 id="help-title">You are not alone</h2>
        <p>
          If you feel scared, unsafe, or really sad, talk to someone right now. These are free, any
          time.
        </p>
        <ul>
          <li>
            <a href="tel:988">
              <b>Call 988</b>
              <span>Crisis line, talk to someone</span>
            </a>
          </li>
          <li>
            <a href="sms:741741?&body=HOME">
              <b>Text HOME to 741741</b>
              <span>Crisis Text Line, if typing is easier</span>
            </a>
          </li>
          <li>
            <a href="tel:18004224453">
              <b>Call Childhelp</b>
              <span>1-800-422-4453, if someone is hurting you</span>
            </a>
          </li>
          <li>
            <a href="tel:911">
              <b>Call 911</b>
              <span>Emergency</span>
            </a>
          </li>
        </ul>
        <p>You can also tell a grown-up you trust.</p>
        <form method="dialog">
          <button type="submit" className={forward ? "btn go calm" : "btn go"}>
            {forward ? "Close and go back to Glowy" : "Back to the show"}
          </button>
        </form>
      </dialog>
    </>
  );
}
