import { useState } from "react";
import { deleteAccount } from "./auth";
import { Modal } from "./Modal";

// Spells out what goes and what stays before anything is deleted. Stays open
// afterwards (by then signed out) to say it is done.
export function DeleteAccountModal({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    setBusy(true);
    setError("");
    const result = await deleteAccount();
    setBusy(false);
    if (result.ok) setDone(true);
    else setError(result.message);
  };

  if (done) {
    return (
      <Modal title="Account deleted" onClose={onClose}>
        <div className="modal-form">
          <p>Your account has been deleted. Thanks for watching with us.</p>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Delete your account?" onClose={busy ? () => {} : onClose}>
      <div className="modal-form">
        <p>This happens right away and can't be undone.</p>
        <ul className="delete-list">
          <li>Your account, ratings and notes are deleted.</li>
          <li>Titles you added to a shared room stay for the others, without your name.</li>
          <li>A room where you are the only member is deleted, with its list.</li>
        </ul>
        {error && <p className="auth-message error">{error}</p>}
        <div className="modal-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            Keep my account
          </button>
          <button type="button" className="remove-button" disabled={busy} onClick={() => void remove()}>
            {busy ? "Deleting..." : "Delete my account"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
