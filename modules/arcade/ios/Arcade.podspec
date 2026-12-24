Pod::Spec.new do |s|
  s.name           = 'Arcade'
  s.version        = '1.0.0'
  s.summary        = 'Plays web games from files on the phone, with real vibration'
  s.description    = s.summary
  s.license        = 'MIT'
  s.author         = 'Kai\'s AI Labs'
  s.homepage       = 'https://kaisailabs.com'
  s.platforms      = { :ios => '18.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'WebKit', 'CoreHaptics', 'CryptoKit', 'GameController', 'SwiftUI'
  s.source_files   = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
