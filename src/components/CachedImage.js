import React, { memo, useEffect, useState } from 'react';
import { Image, Platform, StyleSheet } from 'react-native';
import {
  IMAGE_HEADERS,
  getCachedMediaSync,
  normalizeMediaUrl,
  resolveCachedMedia,
} from '../utils/mediaCache';

function CachedImage({ uri, style, radius, resizeMode = 'cover', alt = '' }) {
  const normalized = normalizeMediaUrl(uri);
  const [resolvedUri, setResolvedUri] = useState(() => getCachedMediaSync(normalized) || normalized);

  useEffect(() => {
    let active = true;
    if (!normalized) {
      setResolvedUri('');
      return () => {
        active = false;
      };
    }
    const hit = getCachedMediaSync(normalized);
    if (hit) {
      setResolvedUri(hit);
      return () => {
        active = false;
      };
    }
    setResolvedUri(normalized);
    resolveCachedMedia(normalized).then((cachedUri) => {
      if (active && cachedUri) {
        setResolvedUri(cachedUri);
      }
    });
    return () => {
      active = false;
    };
  }, [normalized]);

  if (!resolvedUri) return null;

  const extraStyle = radius != null ? { borderRadius: radius } : null;

  if (Platform.OS === 'web') {
    const flat = StyleSheet.flatten([style, extraStyle]) || {};
    const objectFit = resizeMode === 'contain' ? 'contain' : 'cover';
    return (
      <img
        src={resolvedUri}
        style={{ ...flat, objectFit, display: 'block' }}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        alt={alt}
      />
    );
  }

  const isLocal = resolvedUri.startsWith('file://') || resolvedUri.startsWith('content://');
  const source = isLocal ? { uri: resolvedUri } : { uri: resolvedUri, headers: IMAGE_HEADERS };
  return <Image source={source} style={[style, extraStyle]} resizeMode={resizeMode} />;
}

export default memo(CachedImage);
