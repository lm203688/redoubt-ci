@'
Pod::Spec.new do |s|
  s.name           = 'ReviewPrompt'
  s.version        = '1.0.0'
  s.summary        = 'StoreKit rating prompt that only asks after real use'
  s.description    = 'Counts opens and completed records on device, then asks the system for a rating once per 120 days.'
  s.author         = 'App Maintainers'
  s.homepage       = 'https://example.com'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.0' }
  s.source         = { :path => '.' }
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.dependency 'ExpoModulesCore'
end
'@ | Set-Content -LiteralPath $dst -Encoding UTF8
