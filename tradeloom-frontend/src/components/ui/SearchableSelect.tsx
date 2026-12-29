'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useTranslations } from 'use-intl';

export interface SearchableSelectOption {
  value: string;
  label: string;
  description?: string;
}

interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  emptyMessage?: string;
  /**
   * Server-side search: called with the query as the user types, and `options` are
   * taken as already filtered. Use for lists too long to load at once.
   */
  onSearchChange?: (query: string) => void;
  /** Label for the selected value when it is not among the current options. */
  selectedLabel?: string;
  isLoading?: boolean;
  /** The trigger's id, so a `<label htmlFor>` names it */
  id?: string;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  disabled = false,
  required = false,
  className = '',
  emptyMessage,
  onSearchChange,
  selectedLabel,
  isLoading = false,
  id,
}: SearchableSelectProps) {
  const t = useTranslations('ui');
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The click-outside listener is registered once; it reads the latest callback here
  const onSearchChangeRef = useRef(onSearchChange);
  useEffect(() => {
    onSearchChangeRef.current = onSearchChange;
  });

  // Find selected option label
  const selectedOption = options.find((opt) => opt.value === value);
  const shownLabel = selectedOption?.label ?? (value ? selectedLabel : undefined);

  // Filter options based on search query
  const filteredOptions = useMemo(() => {
    if (onSearchChange || !searchQuery.trim()) return options;
    const query = searchQuery.toLowerCase();
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(query) ||
        opt.description?.toLowerCase().includes(query)
    );
  }, [options, searchQuery, onSearchChange]);

  const updateSearch = (query: string) => {
    setSearchQuery(query);
    onSearchChange?.(query);
  };

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchQuery('');
        onSearchChangeRef.current?.('');
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Focus search input when dropdown opens
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  const handleSelect = (optionValue: string) => {
    onChange(optionValue);
    setIsOpen(false);
    updateSearch('');
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!required) {
      onChange('');
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Trigger button */}
      <button
        id={id}
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`
          w-full flex items-center justify-between px-3 py-2 text-left ${value && !required && !disabled ? 'pr-16' : ''}
          border border-gray-300 rounded-lg shadow-sm text-sm
          ${disabled ? 'bg-gray-100 cursor-not-allowed text-gray-500' : 'bg-white cursor-pointer hover:border-gray-400'}
          focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500
        `}
      >
        <span className={shownLabel ? 'text-gray-900' : 'text-gray-500'}>
          {shownLabel ?? placeholder ?? t('select')}
        </span>
        <div className="flex items-center gap-1">
          <svg
            aria-hidden="true"
            className={`w-5 h-5 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>
      {/* Clear: beside the trigger, not inside it (a button cannot hold a button) */}
      {value && !required && !disabled && (
        <button
          type="button"
          onClick={handleClear}
          aria-label={t('clear')}
          className="absolute right-9 top-1/2 -translate-y-1/2 p-0.5 hover:bg-gray-200 rounded text-gray-500 hover:text-gray-600"
        >
          <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg">
          {/* Search input */}
          <div className="p-2 border-b border-gray-200">
            <div className="relative">
              <svg
                className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => updateSearch(e.target.value)}
                onKeyDown={(e) => {
                  // Escape closes the list, not the dialog around it (useEscapeKey listens on the document)
                  if (e.key !== 'Escape') return;
                  e.preventDefault();
                  e.stopPropagation();
                  setIsOpen(false);
                }}
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder ?? t('search')}
                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
          </div>

          {/* Options list */}
          <div className="max-h-60 overflow-y-auto">
            {isLoading ? (
              <div className="px-3 py-4 text-sm text-gray-500 text-center">{t('loading')}</div>
            ) : filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-sm text-gray-500 text-center">
                {searchQuery.trim() ? t('noMatches') : (emptyMessage ?? t('noOptions'))}
              </div>
            ) : (
              filteredOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleSelect(option.value)}
                  className={`
                    w-full px-3 py-2 text-left text-sm hover:bg-blue-50
                    ${option.value === value ? 'bg-blue-50 text-blue-700' : 'text-gray-900'}
                  `}
                >
                  <div className="font-medium">{option.label}</div>
                  {option.description && (
                    <div className="text-xs text-gray-500 mt-0.5">{option.description}</div>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

