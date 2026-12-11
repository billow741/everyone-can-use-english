import React, { createContext, useContext, useState, useCallback } from "react";

export interface PronunciationCoachOptions {
  referenceText: string;
  audioUrl?: string;
  audioStart?: number;
  audioEnd?: number;
  translation?: string;
  phonicsFocus?: string;
  source?: "story" | "phonics" | "phonemes" | "chat" | "vocabulary" | "home" | "custom" | "quote" | "correction" | "listening" | "world" | "companion";
  contextTitle?: string;
  contextRef?: string;
  archiveContext?: {
    source: "dialogue" | "quote" | "correction" | "family" | "listening" | "world" | "companion";
    contextRef: string;
  };
  bookMeta?: {
    bookId?: string;
    bookTitle?: string;
    page?: number | string;
    returnToModal?: boolean | string;
  };
  onSuccess?: (assessment: PronunciationAssessmentType) => void;
  onCancel?: () => void;
  /** true 时评测成功后只关弹窗回填分数，不跳评测详情页（如诊断测弹窗内完成） */
  stayInPlace?: boolean;
  /** true 时免深度评测配额（诊断测/牛津定级），仍真实测量入档不占日常次数 */
  quotaExempt?: boolean;
}

interface PronunciationCoachContextType {
  isOpen: boolean;
  options: PronunciationCoachOptions | null;
  openAssessment: (options: PronunciationCoachOptions) => void;
  closeAssessment: (opts?: { notifyCancel?: boolean }) => void;
  lastAssessment: PronunciationAssessmentType | null;
  setLastAssessment: (assessment: PronunciationAssessmentType | null) => void;
}

export const PronunciationCoachContext = createContext<PronunciationCoachContextType>({
  isOpen: false,
  options: null,
  openAssessment: () => {},
  closeAssessment: () => {},
  lastAssessment: null,
  setLastAssessment: () => {},
});

export const PronunciationCoachProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [options, setOptions] = useState<PronunciationCoachOptions | null>(null);
  const [lastAssessment, setLastAssessment] = useState<PronunciationAssessmentType | null>(null);

  const openAssessment = useCallback((newOptions: PronunciationCoachOptions) => {
    setOptions(newOptions);
    setIsOpen(true);
  }, []);

  const closeAssessment = useCallback((opts?: { notifyCancel?: boolean }) => {
    if (opts?.notifyCancel !== false && options?.onCancel) {
      try {
        options.onCancel();
      } catch (err) {
        console.warn("Pronunciation coach cancel callback error:", err);
      }
    }
    setIsOpen(false);
    setOptions(null);
  }, [options]);

  return (
    <PronunciationCoachContext.Provider
      value={{
        isOpen,
        options,
        openAssessment,
        closeAssessment,
        lastAssessment,
        setLastAssessment,
      }}
    >
      {children}
    </PronunciationCoachContext.Provider>
  );
};

export const usePronunciationCoach = () => useContext(PronunciationCoachContext);
