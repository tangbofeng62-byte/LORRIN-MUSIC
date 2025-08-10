// service-worker.js
// 缓存名称和版本
const CACHE_NAME = 'lorrins-music-cache-v1';
const AUDIO_CACHE_NAME = 'lorrins-audio-cache-v1';

// 需要预缓存的核心资源
const CORE_ASSETS = [
  '/',
  '/final_design.html',
  '/player_script.js',
  '/lyrics_display.js',
  '/music_logo.svg',
  // 添加其他核心CSS和JS文件
];

// 安装Service Worker并缓存核心资源
self.addEventListener('install', (event) => {
  console.log('Service Worker 正在安装');
  event.waitUntil(
    Promise.all([
      // 缓存核心资源
      caches.open(CACHE_NAME)
        .then(cache => cache.addAll(CORE_ASSETS))
        .catch(error => console.error('缓存核心资源失败:', error)),
      // 创建音频缓存但不立即填充
      caches.open(AUDIO_CACHE_NAME)
        .catch(error => console.error('创建音频缓存失败:', error))
    ])
    .then(() => self.skipWaiting()) // 跳过等待，立即激活
  );
});

// 激活Service Worker并清理旧缓存
self.addEventListener('activate', (event) => {
  console.log('Service Worker 已激活');
  event.waitUntil(
    caches.keys()
      .then(cacheNames => {
        return Promise.all(
          cacheNames.map(cacheName => {
            if (cacheName !== CACHE_NAME && cacheName !== AUDIO_CACHE_NAME) {
              console.log('删除旧缓存:', cacheName);
              return caches.delete(cacheName);
            }
          })
        );
      })
      .then(() => self.clients.claim()) // 立即控制所有客户端
  );
});

// 拦截请求并从缓存提供资源
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // 处理音频文件请求
  if (request.url.match(/\.(mp3|wav|ogg)$/)) {
    event.respondWith(
      caches.open(AUDIO_CACHE_NAME)
        .then(cache => {
          return cache.match(request)
            .then(response => {
              if (response) {
                // 从缓存返回
                return response;
              }
              // 否则从网络获取并缓存
              return fetch(request)
                .then(networkResponse => {
                  // 只缓存成功的响应
                  if (networkResponse.ok) {
                    cache.put(request, networkResponse.clone());
                  }
                  return networkResponse;
                })
                .catch(error => {
                  console.error('获取音频失败:', error);
                  // 返回离线备用响应
                  return new Response('音频无法加载，请检查网络连接', {
                    status: 503,
                    statusText: 'Service Unavailable'
                  });
                });
            });
        })
    );
    return;
  }

  // 处理SVG图片请求
  if (request.url.match(/\.svg$/)) {
    event.respondWith(
      caches.open(CACHE_NAME)
        .then(cache => {
          return cache.match(request)
            .then(response => {
              if (response) {
                return response;
              }
              return fetch(request)
                .then(networkResponse => {
                  if (networkResponse.ok) {
                    cache.put(request, networkResponse.clone());
                  }
                  return networkResponse;
                });
            });
        })
    );
    return;
  }

  // 处理其他请求
  event.respondWith(
    caches.match(request)
      .then(response => {
        if (response) {
          return response;
        }
        return fetch(request)
          .then(networkResponse => {
            // 只缓存GET请求和成功的响应
            if (request.method === 'GET' && networkResponse.ok) {
              caches.open(CACHE_NAME)
                .then(cache => cache.put(request, networkResponse.clone()))
                .catch(error => console.error('缓存资源失败:', error));
            }
            return networkResponse;
          })
          .catch(error => {
            console.error('网络请求失败:', error);
            // 可以在这里提供离线备用页面
            return caches.match('/offline.html');
          });
      })
  );
});

// 监听消息事件，用于手动缓存音频
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CACHE_AUDIO') {
    const audioUrl = event.data.url;
    console.log('接收到缓存音频请求:', audioUrl);

    caches.open(AUDIO_CACHE_NAME)
      .then(cache => {
        return fetch(audioUrl)
          .then(response => {
            if (response.ok) {
              cache.put(audioUrl, response);
              console.log('音频已缓存:', audioUrl);
              event.ports[0].postMessage({ success: true, url: audioUrl });
            } else {
              console.error('缓存音频失败: 响应不ok', audioUrl);
              event.ports[0].postMessage({ success: false, url: audioUrl, error: '响应不ok' });
            }
          })
          .catch(error => {
            console.error('缓存音频失败:', error);
            event.ports[0].postMessage({ success: false, url: audioUrl, error: error.message });
          });
      });
  }
});