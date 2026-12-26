Pod::Spec.new do |s|
  s.name           = 'PdfPageRenderer'
  s.version        = '1.0.0'
  s.summary        = 'Offline native PDF page renderer for BillKeeper'
  s.description    = 'Renders PDF pages to high-res JPEG bitmaps for on-device OCR'
  s.license        = 'MIT'
  s.author         = 'BillKeeper'
  s.homepage       = 'https://github.com/Kishorek08/BillKeeper'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.source_files = "**/*.{h,m,swift}"
end
