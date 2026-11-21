import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  ReactNode,
  useEffect,
} from 'react';
import { AppDialog, DialogAction } from './AppDialog';
import { Toast, ToastProps } from './Toast';
import { StrongConfirmModal } from './StrongConfirmModal';
import { OfflineBanner } from './OfflineBanner';
import {
  AppError,
  registerErrorPresenter,
  ErrorPresentation,
} from '../../services/errors/appError';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export interface StrongConfirmOptions {
  title: string;
  message: string;
  confirmWord?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export interface ShowDialogOptions {
  title: string;
  message: string;
  primaryAction?: DialogAction;
  secondaryAction?: DialogAction;
  thirdAction?: DialogAction;
  dismissible?: boolean;
}

export interface ShowToastOptions {
  message: string;
  type?: 'info' | 'success' | 'error';
  action?: {
    label: string;
    onPress: () => void;
  };
  durationMs?: number;
}

interface QueuedDialog {
  options: ShowDialogOptions;
  resolve?: (value: any) => void;
}

interface QueuedStrongConfirm {
  options: StrongConfirmOptions;
  resolve: (value: boolean) => void;
}

interface FeedbackContextType {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  strongConfirm: (options: StrongConfirmOptions) => Promise<boolean>;
  showDialog: (options: ShowDialogOptions) => void;
  showToast: (options: ShowToastOptions) => void;
}

const FeedbackContext = createContext<FeedbackContextType | null>(null);

// Imperative module-level delegates so confirm() and toast() work anywhere
let imperativeConfirm: ((options: ConfirmOptions) => Promise<boolean>) | null = null;
let imperativeStrongConfirm: ((options: StrongConfirmOptions) => Promise<boolean>) | null = null;
let imperativeShowDialog: ((options: ShowDialogOptions) => void) | null = null;
let imperativeShowToast: ((options: ShowToastOptions) => void) | null = null;

export const confirm = (options: ConfirmOptions): Promise<boolean> => {
  if (imperativeConfirm) {
    return imperativeConfirm(options);
  }
  return Promise.resolve(false);
};

export const strongConfirm = (options: StrongConfirmOptions): Promise<boolean> => {
  if (imperativeStrongConfirm) {
    return imperativeStrongConfirm(options);
  }
  return Promise.resolve(false);
};

export const showDialog = (options: ShowDialogOptions): void => {
  if (imperativeShowDialog) {
    imperativeShowDialog(options);
  }
};

export const toast = (options: ShowToastOptions | string): void => {
  const opts: ShowToastOptions = typeof options === 'string' ? { message: options } : options;
  if (imperativeShowToast) {
    imperativeShowToast(opts);
  }
};

export const FeedbackProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Dialog queue
  const [activeDialog, setActiveDialog] = useState<ShowDialogOptions | null>(null);
  const dialogQueue = useRef<QueuedDialog[]>([]);

  // Strong confirm state
  const [activeStrongConfirm, setActiveStrongConfirm] = useState<{
    options: StrongConfirmOptions;
    resolve: (val: boolean) => void;
  } | null>(null);

  // Toast state (one at a time)
  const [activeToast, setActiveToast] = useState<ToastProps | null>(null);

  // Present next dialog in queue
  const processNextDialog = useCallback(() => {
    if (dialogQueue.current.length > 0) {
      const next = dialogQueue.current.shift()!;
      setActiveDialog(next.options);
    } else {
      setActiveDialog(null);
    }
  }, []);

  const queueDialog = useCallback(
    (options: ShowDialogOptions, resolve?: (val: any) => void) => {
      if (!activeDialog) {
        setActiveDialog(options);
      } else {
        dialogQueue.current.push({ options, resolve });
      }
    },
    [activeDialog]
  );

  const handleShowDialog = useCallback(
    (options: ShowDialogOptions) => {
      queueDialog(options);
    },
    [queueDialog]
  );

  const handleConfirm = useCallback(
    (options: ConfirmOptions): Promise<boolean> => {
      return new Promise((resolve) => {
        const dialogOpts: ShowDialogOptions = {
          title: options.title,
          message: options.message,
          primaryAction: {
            label: options.confirmLabel || (options.destructive ? 'Delete' : 'Confirm'),
            destructive: options.destructive,
            onPress: () => {
              setActiveDialog(null);
              processNextDialog();
              resolve(true);
            },
          },
          secondaryAction: {
            label: options.cancelLabel || 'Cancel',
            onPress: () => {
              setActiveDialog(null);
              processNextDialog();
              resolve(false);
            },
          },
          dismissible: true,
        };

        queueDialog(dialogOpts, resolve);
      });
    },
    [queueDialog, processNextDialog]
  );

  const handleStrongConfirm = useCallback((options: StrongConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setActiveStrongConfirm({ options, resolve });
    });
  }, []);

  const handleShowToast = useCallback((options: ShowToastOptions) => {
    setActiveToast({
      message: options.message,
      type: options.type,
      action: options.action,
      durationMs: options.durationMs,
      onDismiss: () => setActiveToast(null),
    });
  }, []);

  // Set imperative delegates
  useEffect(() => {
    imperativeConfirm = handleConfirm;
    imperativeStrongConfirm = handleStrongConfirm;
    imperativeShowDialog = handleShowDialog;
    imperativeShowToast = handleShowToast;

    // Register with AppError dispatcher
    const unsub = registerErrorPresenter((error: AppError, presentation: ErrorPresentation) => {
      if (presentation === 'toast') {
        handleShowToast({
          message: error.userMessage,
          type: 'error',
        });
      } else if (presentation === 'dialog') {
        handleShowDialog({
          title: 'Notice',
          message: error.userMessage,
          primaryAction: {
            label: 'OK',
            onPress: () => {
              setActiveDialog(null);
              processNextDialog();
            },
          },
        });
      }
    });

    return () => {
      imperativeConfirm = null;
      imperativeStrongConfirm = null;
      imperativeShowDialog = null;
      imperativeShowToast = null;
      unsub();
    };
  }, [handleConfirm, handleStrongConfirm, handleShowDialog, handleShowToast, processNextDialog]);

  return (
    <FeedbackContext.Provider
      value={{
        confirm: handleConfirm,
        strongConfirm: handleStrongConfirm,
        showDialog: handleShowDialog,
        showToast: handleShowToast,
      }}
    >
      {children}

      {/* Global Offline/Reconnecting Banner */}
      <OfflineBanner />

      {/* Global Toast Overlay */}
      {activeToast ? <Toast {...activeToast} /> : null}

      {/* Global In-App Dialog */}
      {activeDialog ? (
        <AppDialog
          visible={true}
          title={activeDialog.title}
          message={activeDialog.message}
          primaryAction={{
            label: activeDialog.primaryAction?.label || 'OK',
            destructive: activeDialog.primaryAction?.destructive,
            onPress: () => {
              const customOnPress = activeDialog.primaryAction?.onPress;
              setActiveDialog(null);
              processNextDialog();
              if (customOnPress) {
                void customOnPress();
              }
            },
          }}
          secondaryAction={
            activeDialog.secondaryAction
              ? {
                  ...activeDialog.secondaryAction,
                  onPress: () => {
                    const customOnPress = activeDialog.secondaryAction?.onPress;
                    setActiveDialog(null);
                    processNextDialog();
                    if (customOnPress) {
                      void customOnPress();
                    }
                  },
                }
              : undefined
          }
          thirdAction={
            activeDialog.thirdAction
              ? {
                  ...activeDialog.thirdAction,
                  onPress: () => {
                    const customOnPress = activeDialog.thirdAction?.onPress;
                    setActiveDialog(null);
                    processNextDialog();
                    if (customOnPress) {
                      void customOnPress();
                    }
                  },
                }
              : undefined
          }
          dismissible={activeDialog.dismissible ?? true}
          onDismiss={() => {
            setActiveDialog(null);
            processNextDialog();
          }}
        />
      ) : null}

      {/* Global Strong Confirmation Modal */}
      {activeStrongConfirm ? (
        <StrongConfirmModal
          visible={true}
          title={activeStrongConfirm.options.title}
          message={activeStrongConfirm.options.message}
          confirmWord={activeStrongConfirm.options.confirmWord || 'DELETE'}
          confirmLabel={activeStrongConfirm.options.confirmLabel || 'Delete'}
          cancelLabel={activeStrongConfirm.options.cancelLabel || 'Cancel'}
          destructive={activeStrongConfirm.options.destructive ?? true}
          onConfirm={() => {
            activeStrongConfirm.resolve(true);
            setActiveStrongConfirm(null);
          }}
          onCancel={() => {
            activeStrongConfirm.resolve(false);
            setActiveStrongConfirm(null);
          }}
        />
      ) : null}
    </FeedbackContext.Provider>
  );
};

export const useFeedback = (): FeedbackContextType => {
  const context = useContext(FeedbackContext);
  if (!context) {
    throw new Error('useFeedback must be used within a FeedbackProvider');
  }
  return context;
};
