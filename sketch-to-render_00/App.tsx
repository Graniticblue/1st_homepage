
import React, { useState, useCallback, useEffect } from 'react';
import { ImageUploader } from './components/ImageUploader';
import { LoadingSpinner } from './components/LoadingSpinner';
import { HistoryPanel } from './components/HistoryPanel';
import { generateRendering, retouchRendering } from './services/geminiService';
import { SparklesIcon, DownloadIcon, RefreshIcon, CloseIcon, MagicWandIcon, ChevronLeftIcon, ChevronRightIcon, ZoomInIcon, TrashIcon } from './components/Icons';
import { Logo } from './components/Logo';
import JSZip from 'jszip';

const App: React.FC = () => {
  const [styleRefImage, setStyleRefImage] = useState<string | null>(null);
  const [newSketchupImage, setNewSketchupImage] = useState<string | null>(null);
  const [textFeedback, setTextFeedback] = useState<string>('');
  
  const [history, setHistory] = useState<string[]>([]);
  
  // selectedImage represents the "Result" image in the main view
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  // retouchSourceImage represents the "Original" image in the split view
  const [retouchSourceImage, setRetouchSourceImage] = useState<string | null>(null);
  
  // Determines which image is the base for the NEXT retouch operation
  const [activeRetouchTarget, setActiveRetouchTarget] = useState<'source' | 'result' | null>(null);

  // Visual feedback state for missing selection in split view
  const [selectionError, setSelectionError] = useState<boolean>(false);

  const [checkedImages, setCheckedImages] = useState<string[]>([]);
  
  // Map to store custom filenames/memos for images. Key: ImageURL, Value: Name
  const [imageNames, setImageNames] = useState<Record<string, string>>({});
  
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRetouching, setIsRetouching] = useState<boolean>(false);
  const [isZipping, setIsZipping] = useState<boolean>(false);
  const [retouchPrompt, setRetouchPrompt] = useState<string>('');
  
  // Stores the index of the image currently in the lightbox (null if closed)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  
  const [loadingMessage, setLoadingMessage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  // State for Step Progress Bar
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Keyboard navigation for Lightbox
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (lightboxIndex === null) return;

      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev !== null && prev < history.length - 1 ? prev + 1 : prev));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxIndex, history.length]);

  const handleGenerate = useCallback(async () => {
    if (!styleRefImage || !newSketchupImage) {
      setError('Please upload both a style reference and a SketchUp image.');
      return;
    }
    setIsLoading(true);
    setLoadingMessage('Generating photorealistic rendering...');
    setError(null);
    setSelectionError(false);
    
    // Reset split view when generating new image
    setRetouchSourceImage(null);
    setSelectedImage(null);
    setActiveRetouchTarget(null);

    try {
      const result = await generateRendering(styleRefImage, newSketchupImage, textFeedback);
      setHistory(prev => [result, ...prev]);
      setSelectedImage(result);
    } catch (e) {
      console.error(e);
      setError(`Failed to generate rendering: ${e instanceof Error ? e.message : 'An unknown error occurred.'}`);
    } finally {
      setIsLoading(false);
    }
  }, [styleRefImage, newSketchupImage, textFeedback]);

  const handleRetouch = useCallback(async () => {
    let sourceToUse: string | null = null;

    if (!retouchSourceImage) {
        sourceToUse = selectedImage;
    } else {
        if (!activeRetouchTarget) {
            setSelectionError(true);
            setTimeout(() => setSelectionError(false), 2000);
            return;
        }

        if (activeRetouchTarget === 'result' && selectedImage) {
            sourceToUse = selectedImage;
        } else {
            sourceToUse = retouchSourceImage;
        }
    }

    if (!sourceToUse || !retouchPrompt.trim()) return;

    setIsRetouching(true);
    setLoadingMessage('Retouching image...');
    setError(null);
    setSelectionError(false);

    setRetouchSourceImage(sourceToUse); 
    setSelectedImage(null); 
    setActiveRetouchTarget(null); 

    try {
        const result = await retouchRendering(sourceToUse, retouchPrompt);
        setHistory(prev => [result, ...prev]);
        setSelectedImage(result);
        setRetouchPrompt(''); 
    } catch (e) {
        console.error(e);
        setError(`Failed to retouch image: ${e instanceof Error ? e.message : 'An unknown error occurred.'}`);
    } finally {
        setIsRetouching(false);
    }
  }, [selectedImage, retouchSourceImage, retouchPrompt, activeRetouchTarget]);

  const handleEditFromHistory = (image: string) => {
      setRetouchSourceImage(image);
      setSelectedImage(null);
      setActiveRetouchTarget('source'); 
      setLightboxIndex(null);
  };

  const downloadImage = (imageUrl: string, index?: number) => {
    if (!imageUrl) return;
    const link = document.createElement('a');
    link.href = imageUrl;
    
    const customName = imageNames[imageUrl];
    let filename = '';
    
    if (customName && customName.trim() !== '') {
        filename = customName.trim();
        if (filename.toLowerCase().endsWith('.png')) {
            filename = filename.slice(0, -4);
        }
    } else {
        filename = `생성 히스토리-${Date.now()}`;
        if (index !== undefined) {
            filename += `-${index}`;
        }
    }
    
    link.download = `${filename}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  
  const handleDownloadBatch = async () => {
    if (checkedImages.length === 0) return;
    
    setIsZipping(true);
    
    try {
        const zip = new JSZip();
        const nameCounts: Record<string, number> = {};

        const promises = checkedImages.map(async (url, index) => {
             const base64Data = url.split(',')[1];
             let baseName = '';
             const customName = imageNames[url];
             
             if (customName && customName.trim() !== '') {
                 baseName = customName.trim();
                 if (baseName.toLowerCase().endsWith('.png')) {
                     baseName = baseName.slice(0, -4);
                 }
             } else {
                 baseName = `generated-rendering-${index + 1}`;
             }
             
             let fileName = baseName;
             if (nameCounts[baseName] !== undefined) {
                 nameCounts[baseName]++;
                 fileName = `${baseName}(${nameCounts[baseName]})`;
             } else {
                 nameCounts[baseName] = 0;
             }
             
             zip.file(`${fileName}.png`, base64Data, {base64: true});
        });

        await Promise.all(promises);
        
        const content = await zip.generateAsync({type: "blob"});
        const link = document.createElement('a');
        link.href = URL.createObjectURL(content);
        
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        
        link.download = `renderings-${year}-${month}-${day}-${hours}${minutes}.zip`;
        
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

    } catch (e) {
        console.error("Failed to zip images:", e);
        setError("Failed to create zip file.");
    } finally {
        setIsZipping(false);
    }
  };

  const handleToggleCheck = (image: string) => {
    setCheckedImages(prev => {
        if (prev.includes(image)) {
            return prev.filter(img => img !== image);
        } else {
            return [...prev, image];
        }
    });
  };
  
  const handleRenameImages = (newName: string) => {
    if (checkedImages.length === 0) return;
    
    setImageNames(prev => {
        const next = { ...prev };
        checkedImages.forEach(img => {
            next[img] = newName;
        });
        return next;
    });
  };

  const handleDeleteHistoryItem = (index: number) => {
    setHistory(prev => {
      const newHistory = [...prev];
      const [removed] = newHistory.splice(index, 1);
      
      if (selectedImage === removed) {
        setSelectedImage(null);
      }
      
      if (checkedImages.includes(removed)) {
        setCheckedImages(curr => curr.filter(img => img !== removed));
      }
      
      if (imageNames[removed]) {
          setImageNames(curr => {
              const next = { ...curr };
              delete next[removed];
              return next;
          });
      }

      if (lightboxIndex !== null) {
        if (lightboxIndex === index) {
            setLightboxIndex(null); 
        } else if (lightboxIndex > index) {
            setLightboxIndex(lightboxIndex - 1);
        }
      }

      return newHistory;
    });
  };

  const handleClearResult = () => {
    setSelectedImage(null);
    setRetouchSourceImage(null);
    setActiveRetouchTarget(null);
    setRetouchPrompt('');
    setSelectionError(false);
  };
  
  const handleReset = () => {
    setStyleRefImage(null);
    setNewSketchupImage(null);
    setTextFeedback('');
    handleClearResult(); 
    setHistory([]);
    setCheckedImages([]);
    setImageNames({});
    setError(null);
    setIsLoading(false);
    setIsRetouching(false);
    setLightboxIndex(null);
    setCurrentStep(1);
  };

  const SectionHeader = ({ title }: { title: string }) => (
      <div className="mb-3">
          <h2 className="text-[24px] font-bold text-slate-800 tracking-tight">{title}</h2>
      </div>
  );

  const renderImagePane = (
    type: 'source' | 'result',
    image: string | null,
    label: string
  ) => {
    const isSplitView = !!retouchSourceImage;
    const isTarget = isSplitView && activeRetouchTarget === type;
    const canSelect = !!image && isSplitView;

    return (
       <div
          onClick={() => canSelect && setActiveRetouchTarget(type)}
          className={`flex-1 flex flex-col min-h-0
            ${canSelect ? 'cursor-pointer' : ''}
          `}
       >
          <label className="text-[14px] font-bold text-slate-500 uppercase tracking-wide mb-1.5 ml-1 self-start">
              {label}
          </label>
          <div className={`relative flex-1 w-full flex items-center justify-center bg-slate-50 border border-slate-300 rounded-[8px] overflow-hidden transition-all duration-200
             ${isTarget ? 'ring-2 ring-blue-500 ring-offset-2 bg-blue-50/30' : 'hover:border-blue-300'}
             ${!image ? 'border-dashed' : ''}
          `}>
            {image ? (
                <div className="relative group w-full h-full flex items-center justify-center overflow-hidden">
                    <img
                        src={image}
                        alt={label}
                        className="max-h-full max-w-full object-contain shadow-sm"
                    />
                    <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center gap-4 backdrop-blur-sm">
                        <button
                            onClick={(e) => { 
                                e.stopPropagation(); 
                                const idx = history.findIndex(img => img === image);
                                if (idx !== -1) setLightboxIndex(idx);
                            }} 
                            className="bg-white text-slate-800 p-2 rounded-xl hover:bg-blue-50 transition-colors shadow-lg border border-slate-200"
                            title="Zoom In"
                        >
                            <ZoomInIcon className="w-5 h-5" />
                        </button>
                    </div>
                </div>
            ) : (
                <div className="text-slate-300 text-sm flex flex-col items-center">
                    <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-3">
                        <MagicWandIcon className="h-6 w-6 opacity-30" />
                    </div>
                    <p>Waiting for result...</p>
                </div>
            )}
          </div>
       </div>
    );
  };

  const currentLightboxImage = lightboxIndex !== null ? history[lightboxIndex] : null;
  const lightboxBtnStyle = "p-3 text-white hover:text-blue-200 bg-black/60 hover:bg-black/80 rounded-xl transition-all backdrop-blur-sm border border-white/10";

  return (
    <div className="min-h-screen bg-[#F5F7F9] text-slate-800 font-sans p-4 md:p-8">
      <div className="max-w-screen-2xl mx-auto relative">
        <Logo />
        <header className="text-center mb-10 mt-2">
          <h1 className="text-[36px] font-bold text-slate-800">
            Sketch To Render AI
          </h1>
          <p className="text-slate-500 text-[18px] mt-1">투시/조감도 자동생성</p>
        </header>

        {/* Step Progress Box - Merged into one box */}
        <div className="bg-white rounded-[8px] shadow-lg mb-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Step 1 */}
                <div 
                    className="lg:col-span-4 py-6 cursor-pointer group flex flex-col"
                    onClick={() => setCurrentStep(prev => prev === 1 ? 2 : 1)}
                >
                    <div className="w-full h-1 bg-blue-600 mb-3 rounded-full"></div>
                    <div className="px-6">
                        <p className="text-blue-600 font-bold text-[14px] mb-1">Step 1</p>
                        <h3 className="text-slate-800 font-bold text-[14px]">렌더링 세팅 입력</h3>
                    </div>
                </div>

                {/* Step 2 */}
                <div 
                    className="lg:col-span-5 py-6 cursor-pointer group flex flex-col"
                    onClick={() => setCurrentStep(3)}
                >
                    <div className={`w-full h-1 mb-3 rounded-full transition-colors duration-300 ${
                        currentStep >= 2 ? 'bg-indigo-600' : 'bg-slate-200'
                    }`}></div>
                    <div className="px-6">
                        <p className={`font-bold text-[14px] mb-1 transition-colors duration-300 ${
                            currentStep >= 2 ? 'text-indigo-600' : 'text-slate-400'
                        }`}>Step 2</p>
                        <h3 className={`font-bold text-[14px] transition-colors duration-300 ${
                            currentStep >= 2 ? 'text-slate-800' : 'text-slate-400'
                        }`}>생성이미지 편집/조정</h3>
                    </div>
                </div>

                {/* Step 3 */}
                <div 
                    className="lg:col-span-3 py-6 flex flex-col"
                >
                    <div className={`w-full h-1 mb-3 rounded-full transition-colors duration-300 ${
                        currentStep >= 3 ? 'bg-teal-600' : 'bg-slate-200'
                    }`}></div>
                    <div className="px-6">
                        <p className={`font-bold text-[14px] mb-1 transition-colors duration-300 ${
                            currentStep >= 3 ? 'text-teal-600' : 'text-slate-400'
                        }`}>Step 3</p>
                        <h3 className={`font-bold text-[14px] transition-colors duration-300 ${
                            currentStep >= 3 ? 'text-slate-800' : 'text-slate-400'
                        }`}>이미지 선별/추출</h3>
                    </div>
                </div>
            </div>
        </div>

        {/* --- MAIN LAYOUT --- */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:items-stretch">
          
          {/* Left Column - INPUTS */}
          <div className="lg:col-span-4 flex flex-col gap-6">
              
              <div className="flex flex-col gap-6 h-full">
                  <div className="bg-white p-5 rounded-[8px] shadow-md flex-grow flex flex-col">
                      <SectionHeader title="렌더링 세팅" />
                      <div className="space-y-4">
                        <ImageUploader label="레퍼런스 이미지" onImageUpload={setStyleRefImage} currentImage={styleRefImage} />
                        <ImageUploader label="스케치업 모델뷰" onImageUpload={setNewSketchupImage} currentImage={newSketchupImage} />
                      </div>
                  </div>
                  
                  {/* Text Feedback & Generate */}
                  <div className="bg-white p-5 rounded-[8px] shadow-md mt-auto">
                      <SectionHeader title="렌더링 실행" />
                      <div className="flex flex-col gap-4 h-[210px]">
                          <div className="flex-1 flex flex-col gap-1">
                              <label htmlFor="text-feedback" className="text-[14px] font-bold text-slate-500">추가지침 입력 (선텍시힝)</label>
                              <textarea
                                  id="text-feedback"
                                  value={textFeedback}
                                  onChange={(e) => setTextFeedback(e.target.value)}
                                  placeholder="E.g., Make it sunset, add more trees, modernize the facade..."
                                  className="w-full h-full p-3 bg-white border border-slate-300 rounded-[8px] text-slate-800 placeholder-slate-400 resize-none focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-200 text-sm"
                              />
                          </div>
                          
                          <button
                            onClick={handleGenerate}
                            disabled={!newSketchupImage || !styleRefImage || isLoading || isRetouching}
                            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold h-11 px-6 rounded-[8px] transition-all shadow-sm flex items-center justify-center gap-2"
                          >
                            {isLoading ? <LoadingSpinner /> : '이미지 생성'}
                            {!isLoading && <SparklesIcon className="h-4 w-4" />}
                          </button>
                      </div>
                  </div>
              </div>
          </div>

          {/* Middle Column - DASHBOARD */}
          <div className="lg:col-span-5 flex flex-col gap-6">
              
              <div className="flex flex-col gap-6 h-full">
                  {/* Rendering Result Window */}
                  <div className="flex flex-col rounded-[8px] bg-white h-full flex-grow shadow-md p-5">
                    <SectionHeader title="이미지 생성" />
                    
                    <div className="flex-grow flex flex-col relative h-full min-h-0 gap-4">
                        {(isLoading || isRetouching) && (
                            <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-white/90 backdrop-blur-sm rounded-[8px]">
                                <LoadingSpinner className="h-8 w-8 text-blue-600 mb-3" />
                                <p className="text-slate-600 font-medium animate-pulse text-sm">{loadingMessage}</p>
                            </div>
                        )}

                        {retouchSourceImage ? (
                            <>
                                {renderImagePane('source', retouchSourceImage, 'Original')}
                                {renderImagePane('result', selectedImage, 'Result')}
                            </>
                        ) : (
                            renderImagePane('result', selectedImage, 'Result')
                        )}
                    </div>
                  </div>
                  
                  {/* Tools & Actions */}
                  <div className="bg-white p-5 rounded-[8px] shadow-md mt-auto opacity-100 transition-opacity">
                      <SectionHeader title="이미지 리터치" />
                        <div className="flex flex-col gap-4 h-[210px]">
                            <div className="flex-1 flex flex-col gap-1">
                                <label className="text-[14px] font-bold text-slate-500">수정 프롬프트</label>
                                <textarea
                                    id="retouch-prompt"
                                    value={retouchPrompt}
                                    onChange={(e) => setRetouchPrompt(e.target.value)}
                                    placeholder={`Modify ${activeRetouchTarget === 'result' ? 'Result' : 'Original'}... (e.g., 'Turn lights on')`}
                                    disabled={!selectedImage && !retouchSourceImage}
                                    className="w-full h-full p-3 bg-white border border-slate-300 rounded-[8px] text-slate-800 placeholder-slate-400 resize-none focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-200 text-sm disabled:bg-slate-50 disabled:text-slate-400"
                                />
                            </div>
                            
                            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-row shrink-0">
                                <button
                                    onClick={handleRetouch}
                                    disabled={isRetouching || !retouchPrompt.trim() || (!selectedImage && !retouchSourceImage)}
                                    className={`col-span-2 sm:flex-1 text-white font-bold h-11 px-4 rounded-[8px] transition-all flex items-center justify-center shadow-sm text-sm
                                        ${selectionError 
                                            ? 'bg-red-500 hover:bg-red-600' 
                                            : 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400'}
                                    `}
                                >
                                    {isRetouching ? <LoadingSpinner /> : selectionError ? '대상 선택' : '이미지 편집'}
                                    {!isRetouching && !selectionError && <MagicWandIcon className="ml-2 h-4 w-4" />}
                                </button>
                                
                                <button
                                    onClick={handleClearResult}
                                    disabled={isLoading || isRetouching || (!selectedImage && !retouchSourceImage)}
                                    className="bg-white hover:bg-slate-50 text-slate-600 border border-slate-300 font-medium h-11 px-4 rounded-[8px] transition-colors flex items-center justify-center shadow-sm text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Clear
                                </button>
                                
                                <button
                                onClick={handleReset}
                                disabled={isLoading || isRetouching}
                                className="bg-white hover:bg-slate-50 text-slate-600 border border-slate-300 font-medium h-11 px-4 rounded-[8px] transition-colors flex items-center justify-center shadow-sm text-sm disabled:opacity-50"
                                >
                                Reset
                                </button>
                            </div>
                        </div>
                  </div>
              </div>
          </div>

           {/* Right Column - HISTORY */}
          <div className="lg:col-span-3 flex flex-col gap-6 h-full">
             <div className="bg-white p-5 rounded-[8px] shadow-md h-full flex-grow flex flex-col">
                 <SectionHeader title="이미지 선별" />
                 <div className="flex-grow h-full -mx-2">
                    <HistoryPanel
                        images={history}
                        selectedImage={selectedImage}
                        checkedImages={checkedImages}
                        imageNames={imageNames}
                        onSelectImage={handleEditFromHistory} 
                        onToggleCheck={handleToggleCheck}
                        onZoomImage={(idx) => setLightboxIndex(idx)}
                        onDeleteImage={handleDeleteHistoryItem}
                        onDownloadBatch={handleDownloadBatch}
                        onDownloadImage={(img) => downloadImage(img)}
                        onRenameImages={handleRenameImages}
                        isDownloading={isZipping}
                    />
                </div>
            </div>
          </div>
        </div>

        {/* Lightbox Modal */}
        {currentLightboxImage && (
            <div 
                className="fixed inset-0 bg-slate-900/95 z-50 flex items-center justify-center backdrop-blur-sm select-none"
                onClick={() => setLightboxIndex(null)}
            >
                <div className="absolute top-6 right-6 z-50 flex items-center gap-3">
                    <button
                        className={lightboxBtnStyle}
                        onClick={(e) => {
                            e.stopPropagation();
                            downloadImage(currentLightboxImage, lightboxIndex!);
                        }}
                        title="Download"
                    >
                        <DownloadIcon className="h-5 w-5" />
                    </button>
                    <button 
                        className={lightboxBtnStyle}
                        onClick={() => setLightboxIndex(null)}
                        title="Close"
                    >
                        <CloseIcon className="h-5 w-5" />
                    </button>
                </div>

                {lightboxIndex !== null && lightboxIndex > 0 && (
                    <button
                        className={`absolute left-6 ${lightboxBtnStyle}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            setLightboxIndex(lightboxIndex - 1);
                        }}
                    >
                        <ChevronLeftIcon className="h-6 w-6" />
                    </button>
                )}

                {lightboxIndex !== null && lightboxIndex < history.length - 1 && (
                    <button
                        className={`absolute right-6 ${lightboxBtnStyle}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            setLightboxIndex(lightboxIndex + 1);
                        }}
                    >
                        <ChevronRightIcon className="h-6 w-6" />
                    </button>
                )}

                <img 
                    src={currentLightboxImage} 
                    alt={`Zoomed view ${lightboxIndex}`}
                    className="max-w-[90vw] max-h-[85vh] object-contain shadow-2xl rounded-xl"
                    onClick={(e) => e.stopPropagation()} 
                />
            </div>
        )}

        {error && (
            <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-red-50 border border-red-200 text-red-700 px-6 py-4 rounded-xl shadow-xl z-50 flex items-center gap-4">
              <span className="font-medium">{error}</span>
              <button onClick={() => setError(null)} className="p-1 hover:bg-red-100 rounded-full">
                <CloseIcon className="h-4 w-4 text-red-500" />
              </button>
            </div>
        )}

        <footer className="text-center mt-12 pb-8 text-slate-400 text-xs">
            <p className="font-medium">USUN AX Lab</p>
        </footer>
      </div>
    </div>
  );
};

export default App;
