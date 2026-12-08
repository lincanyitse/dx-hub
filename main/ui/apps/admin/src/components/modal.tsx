import { useEffect, useId, useRef, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

type ModalProps = {
  open: boolean;
  title: string;
  size?: "md" | "lg";
  onClose: () => void;
  children: ReactNode;
};

/**
 * 原生 <dialog> 弹窗。Esc 只走 dialog 的 cancel 事件（不在 window 上监听 keydown，
 * 不与原生行为双触发）：用原生 addEventListener 拦截 cancel，preventDefault 后交
 * onClose 由调用方决定。children 只在 open 时渲染，关闭即卸载，表单 state 随之重置。
 */
export function Modal({ open, title, size = "md", onClose, children }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const mouseDownOnDialog = useRef(false);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    // 原生 cancel 监听：React 的 onCancel 对 cancel 的 preventDefault 转发不可靠，
    // 这里用原生监听确保拦得住浏览器默认关窗（这是唯一处理 Esc 的地方）。
    const handleCancel = (event: Event) => {
      event.preventDefault();
      onCloseRef.current();
    };
    dialog.addEventListener("cancel", handleCancel);
    return () => dialog.removeEventListener("cancel", handleCancel);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      requestAnimationFrame(() => {
        dialog.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus();
      });
    } else if (!open && dialog.open) {
      dialog.close();
      const trigger = triggerRef.current;
      if (trigger && trigger.isConnected) {
        trigger.focus();
      }
      triggerRef.current = null;
    }
  }, [open]);

  useEffect(
    () => () => {
      const dialog = dialogRef.current;
      if (dialog?.open) {
        dialog.close();
      }
    },
    [],
  );

  function handleMouseDown(event: ReactMouseEvent<HTMLDialogElement>) {
    mouseDownOnDialog.current = event.target === event.currentTarget;
  }

  function handleClick(event: ReactMouseEvent<HTMLDialogElement>) {
    // 起点和终点都在 dialog 本体（背景）才算点击背景；卡片内拖选文本、松手落到背景上不算。
    if (mouseDownOnDialog.current && event.target === event.currentTarget) {
      onClose();
    }
    mouseDownOnDialog.current = false;
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby={titleId}
      onMouseDown={handleMouseDown}
      onClick={handleClick}
    >
      <div className={`modal-card${size === "lg" ? " modal-card-lg" : ""}`}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭弹窗">
            ×
          </button>
        </div>
        {open ? children : null}
      </div>
    </dialog>
  );
}

/** 关闭前放弃修改的二次确认（与编辑弹窗并列渲染，原生 top layer 自动堆叠在上层）。 */
export function ConfirmDialog({
  open,
  title = "放弃未保存的修改？",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel}>
      <p className="muted">表单里有没保存的内容，现在关闭会丢掉这些修改。</p>
      <div className="row">
        <button type="button" className="button danger" onClick={onConfirm}>
          放弃修改
        </button>
        <button type="button" className="button secondary" onClick={onCancel}>
          继续编辑
        </button>
      </div>
    </Modal>
  );
}
