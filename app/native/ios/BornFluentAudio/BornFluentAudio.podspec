Pod::Spec.new do |s|
  s.name = 'BornFluentAudio'
  s.version = '0.1.0'
  s.summary = 'Native background audio queue plugin for BornFluent'
  s.license = { :type => 'MIT' }
  s.homepage = 'https://bornfluent.fly.dev/support'
  s.author = { 'BornFluent' => 'support@bornfluent.app' }
  s.source = { :path => '.' }
  s.source_files = 'Sources/**/*.swift'
  s.ios.deployment_target = '15.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.1'
end
